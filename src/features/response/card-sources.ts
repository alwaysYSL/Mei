import { createContext } from "react";
import type { Source } from "../../core/db/types";

/** Sumber jawaban yang sedang dirender, untuk ikon dan link di kaki kartu visual (v1.7). */
export const CardSourcesContext = createContext<Source[] | undefined>(undefined);
