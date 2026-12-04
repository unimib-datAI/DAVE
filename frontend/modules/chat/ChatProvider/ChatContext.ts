import { atom } from 'jotai';
import { State } from './types';
import { initialState } from './state';

export const chatStateAtom = atom<State | undefined>(initialState);
