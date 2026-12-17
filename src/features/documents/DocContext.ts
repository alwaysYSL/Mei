import { createContext } from "react";

/** Percakapan tempat blok dokumen berada, untuk mencari lampiran dasar (edit dokumen). */
export const DocContext = createContext<{ conversationId: string } | null>(null);
