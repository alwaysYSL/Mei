import { createContext } from "react";

/**
 * Percakapan tempat blok berada: untuk mencari lampiran dasar (edit dokumen) dan untuk pilihan
 * jawaban cepat. `canReply`: jawaban terakhir dan Mei tidak sedang menjawab. `idle`: Mei tidak sedang
 * menjawab di percakapan ini (tombol kartu GitHub boleh dipakai dari jawaban lama juga).
 */
export const DocContext = createContext<{ conversationId: string; canReply?: boolean; idle?: boolean } | null>(null);
