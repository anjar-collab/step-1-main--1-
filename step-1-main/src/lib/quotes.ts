export const QUOTES = [
  "Jangan takut memulai, langkah kecil hari ini bisa menjadi perubahan besar.",
  "Ide terbaik lahir dari pertanyaan pertama yang berani kamu tulis.",
  "Konsisten hari ini, hasilnya akan menemuimu nanti.",
  "Tidak ada karya besar yang selesai dalam satu tarikan napas.",
  "Belajar sedikit setiap hari lebih kuat daripada semangat sehari penuh.",
  "Setiap masalah adalah undangan untuk berpikir lebih jernih.",
  "Mulailah berantakan, rapikan sambil berjalan.",
  "Fokus pada satu hal kecil, selesaikan, lalu lanjutkan.",
  "Rasa penasaranmu adalah mesin paling kuat yang kamu punya.",
  "Hari ini cukup satu langkah lebih maju dari kemarin.",
];

export function randomQuote(): string {
  return QUOTES[Math.floor(Math.random() * QUOTES.length)] ?? QUOTES[0]!;
}
