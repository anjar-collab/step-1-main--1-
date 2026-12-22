# Rapikan dan haluskan seluruh tampilan

## Perubahan
- Menambahkan transisi halaman, pesan, tombol, menu, dan panel yang lembut tanpa memperlambat interaksi.
- Menata ulang area chat agar teks panjang, lampiran, rumus, blok kode, tombol jawaban, serta kotak input tidak keluar layar.
- Membuat sidebar, halaman utama, dan mode panggilan lebih stabil pada layar sempit maupun desktop.
- Menghormati pengaturan perangkat yang mengurangi animasi.

## Pemeriksaan
- Memastikan tampilan desktop dan HP tidak memiliki scroll horizontal atau elemen terpotong.
- Menguji halaman utama, percakapan, menu samping, dan mode suara di browser.
- Memastikan aplikasi tetap bebas error setelah perubahan.

## Teknis
- Memakai token desain yang sudah ada dan utilitas animasi global agar gaya tetap konsisten.
- Memperbaiki batas lebar, `min-width`, wrapping, overflow, dan safe-area pada komponen utama.
