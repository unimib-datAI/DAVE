// tRPC procedures for external knowledge services (lib/knowledgeServices/).
// Mounted as `knowledge.*` in _app.ts.

import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createRouter } from '../context';
import { getRequestUser } from '@/lib/documentsBackend/keycloakAuth';
import {
  PermissionDeniedError,
  requireAdmin,
  requirePermission,
} from '@/lib/documentsBackend/permission';
import { CollectionController } from '@/lib/documentsBackend/collectionController';
import { dbConnect } from '@/lib/db/connection';
import {
  KnowledgeServiceModel,
  KnowledgeSyncModel,
} from '@/lib/db/models/KnowledgeService';
import { fetchManifest } from '@/lib/knowledgeServices/client';
import {
  cancelSync,
  isSyncing,
  startSync,
} from '@/lib/knowledgeServices/sync';

function toTrpc(error: any): never {
  if (error instanceof TRPCError) throw error;
  if (error instanceof PermissionDeniedError) {
    throw new TRPCError({ code: 'FORBIDDEN', message: error.message });
  }
  throw new TRPCError({
    code: 'INTERNAL_SERVER_ERROR',
    message: error?.message ?? String(error),
  });
}

async function adminOnly(token: string | undefined) {
  const user = await getRequestUser(token);
  requireAdmin(user);
  return user;
}

async function collectionEditor(token: string | undefined, collectionId: string) {
  const user = await getRequestUser(token);
  await requirePermission(user, 'collections', 'update');
  if (!(await CollectionController.hasAccess(collectionId, user.sub))) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
  }
  return user;
}

export const knowledge = createRouter()
  // Registered services (the API key is never returned).
  .query('list', {
    input: z.object({ token: z.string().optional() }),
    resolve: async ({ input }) => {
      try {
        await getRequestUser(input.token);
        await dbConnect();
        return await KnowledgeServiceModel.find({}).sort({ name: 1 }).lean();
      } catch (e) {
        toTrpc(e);
      }
    },
  })
  // Registers a service by URI: reads its manifest first, so a wrong URI or
  // key fails here instead of later in chat.
  .mutation('register', {
    input: z.object({
      token: z.string().optional(),
      name: z.string().min(1),
      uri: z.string().url(),
      apiKey: z.string().optional(),
      description: z.string().optional(),
      useInChat: z.boolean().optional(),
    }),
    resolve: async ({ input }) => {
      try {
        await adminOnly(input.token);
        await dbConnect();
        let manifest;
        try {
          manifest = await fetchManifest({
            uri: input.uri,
            apiKey: input.apiKey,
          });
        } catch (e: any) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: `Could not read the service manifest: ${e.message}`,
          });
        }
        const { token: _t, ...rest } = input;
        const doc = await KnowledgeServiceModel.create({
          ...rest,
          manifest,
          manifestFetchedAt: new Date(),
        });
        return { id: String(doc._id), manifest };
      } catch (e) {
        toTrpc(e);
      }
    },
  })
  // Re-reads the manifest (capabilities may have changed) and records the outcome.
  .mutation('test', {
    input: z.object({ token: z.string().optional(), id: z.string() }),
    resolve: async ({ input }) => {
      try {
        await adminOnly(input.token);
        await dbConnect();
        const service = await KnowledgeServiceModel.findById(input.id).select(
          '+apiKey'
        );
        if (!service) throw new TRPCError({ code: 'NOT_FOUND' });
        try {
          const manifest = await fetchManifest({
            uri: service.uri,
            apiKey: service.apiKey,
          });
          service.manifest = manifest;
          service.manifestFetchedAt = new Date();
          service.lastError = undefined;
          await service.save();
          return { ok: true as const, manifest };
        } catch (e: any) {
          service.lastError = e.message;
          await service.save();
          return { ok: false as const, error: e.message as string };
        }
      } catch (e) {
        toTrpc(e);
      }
    },
  })
  .mutation('update', {
    input: z.object({
      token: z.string().optional(),
      id: z.string(),
      useInChat: z.boolean().optional(),
      disabled: z.boolean().optional(),
    }),
    resolve: async ({ input }) => {
      try {
        await adminOnly(input.token);
        await dbConnect();
        const { token: _t, id, ...patch } = input;
        await KnowledgeServiceModel.findByIdAndUpdate(id, { $set: patch });
        return true;
      } catch (e) {
        toTrpc(e);
      }
    },
  })
  .mutation('remove', {
    input: z.object({ token: z.string().optional(), id: z.string() }),
    resolve: async ({ input }) => {
      try {
        await adminOnly(input.token);
        await dbConnect();
        await KnowledgeServiceModel.findByIdAndDelete(input.id);
        // Imported documents stay: they are ordinary documents now.
        await KnowledgeSyncModel.deleteMany({ serviceId: input.id });
        return true;
      } catch (e) {
        toTrpc(e);
      }
    },
  })
  // Import the service's knowledge base into a collection, or re-sync it.
  .mutation('startImport', {
    input: z.object({
      token: z.string().optional(),
      serviceId: z.string(),
      collectionId: z.string(),
      full: z.boolean().optional(),
    }),
    resolve: async ({ input }) => {
      try {
        await collectionEditor(input.token, input.collectionId);
        await startSync({
          serviceId: input.serviceId,
          collectionId: input.collectionId,
          token: input.token ?? '',
          full: input.full,
        });
        return true;
      } catch (e) {
        toTrpc(e);
      }
    },
  })
  .mutation('cancelImport', {
    input: z.object({
      token: z.string().optional(),
      serviceId: z.string(),
      collectionId: z.string(),
    }),
    resolve: async ({ input }) => {
      try {
        await collectionEditor(input.token, input.collectionId);
        cancelSync(input.serviceId, input.collectionId);
        return true;
      } catch (e) {
        toTrpc(e);
      }
    },
  })
  // Import state of every service for one collection.
  .query('importStatus', {
    input: z.object({
      token: z.string().optional(),
      collectionId: z.string(),
    }),
    resolve: async ({ input }) => {
      try {
        await collectionEditor(input.token, input.collectionId);
        await dbConnect();
        const links = await KnowledgeSyncModel.find({
          collectionId: input.collectionId,
        }).lean();
        return links.map((l) => ({
          ...l,
          running: isSyncing(l.serviceId, input.collectionId),
        }));
      } catch (e) {
        toTrpc(e);
      }
    },
  });
