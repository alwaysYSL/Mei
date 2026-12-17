import { createContext } from "react";

/**
 * Percakapan tempat blok berada: untuk mencari lampiran dasar (edit dokumen) dan untuk pilihan
 * jawaban cepat. `canReply`: jawaban terakhir dan Mei tidak sedang menjawab.
 */
export const DocContext = createContext<{ conversationId: string; canReply?: boolean } | null>(null);
