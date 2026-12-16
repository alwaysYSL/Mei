import { createMathPlugin } from "@streamdown/math";
import "katex/dist/katex.min.css";

// Plugin rumus (KaTeX) dipisah ke chunk sendiri: ±270 KB yang hanya dibutuhkan jawaban berisi rumus.
// Dimuat oleh MarkdownRenderer saat pertama kali ada rumus, atau di latar belakang setelah aplikasi tenang.
export const mathPlugin = createMathPlugin({ singleDollarTextMath: true });
