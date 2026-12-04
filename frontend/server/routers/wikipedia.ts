import fetchJson from "@/lib/fetchJson";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createRouter } from "../context";
import { Candidate, Document } from "./document";
import { getRequestUser } from "@/lib/documentsBackend/keycloakAuth";
import { LINK_SOURCES, parseSearchReply, searchUrl } from "@/lib/linkSearch";

export type GetDataProps = {
  title: string;
  extract: string;
}

export const wikipedia = createRouter()
  // Link targets for the "Add candidate" form (lib/linkSearch.ts). Goes through
  // the server, so the browser never talks to Wikimedia itself.
  .query('searchLinks', {
    input: z.object({
      token: z.string().optional(),
      query: z.string().trim().min(2).max(200),
      source: z.enum(LINK_SOURCES),
      lang: z.enum(['en', 'it']),
    }),
    resolve: async ({ input }) => {
      try {
        await getRequestUser(input.token);
      } catch (error: any) {
        throw new TRPCError({ code: 'UNAUTHORIZED', message: error?.message ?? 'Unauthorized' });
      }
      const reply = await fetchJson<void, any>(
        searchUrl(input.source, input.query, input.lang),
        { headers: { 'User-Agent': 'DAVE link search' }, timeout: 8000 }
      );
      return parseSearchReply(input.source, reply);
    },
  })
  .query('getData', {
    input: z
      .object({
        id: z.string().optional(),
        title: z.string().optional(),
      }),
    resolve: async ({ input }) => {
      const { id, title } = input;
      let query = '';
      if (id) {
        query = `pageids=${id}`
      } else if (title) {
        query = `titles=${title}`
      }

      if (!query) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'id or title are required'
        })
      }
      const data = await fetchJson<void, any>(`https://it.wikipedia.org/w/api.php?format=json&action=query&prop=extracts&exintro&explaintext&redirects=1&${query}`);

      const objData = Object.values(data.query.pages)[0] as GetDataProps;
      return {
        title: objData.title,
        extract: objData.extract.slice(0, 300)
      }
    },
  })