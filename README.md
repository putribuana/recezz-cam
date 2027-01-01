# RecezzCam

Photobooth di browser. Pengunjung memilih satu dari tujuh frame, difoto tiga kali dengan hitungan mundur 3, 2, 1 di tengah kamera, lalu dua strip foto keluar pelan dari bawah seperti struk: strip foto asli dan strip karikatur. Karikaturnya digambar di laptop ini juga, dengan warna baju, hijab, rambut, kacamata, ekspresi, dan isyarat tangan yang dibaca dari foto. Tidak ada foto yang dikirim ke mana pun.

## Yang dibutuhkan

- Windows, macOS, atau Linux dengan kamera (webcam laptop cukup).
- [Node.js](https://nodejs.org) versi 22 atau lebih baru. Cek dengan `node -v`.
- Browser Chrome atau Edge terbaru di laptop. Aplikasi ini diuji di Chrome; Firefox dan Safari belum diuji.

## Menjalankan

```bash
npm install
npm run dev
```

Browser terbuka sendiri di <http://localhost:5173>. Kalau tidak, buka alamat itu secara manual. Saat masuk ke layar kamera, izinkan kamera ketika browser bertanya.

`npm install` juga menyalin runtime MediaPipe ke `public/mediapipe` (skrip `postinstall`), jadi aplikasi tidak memuat apa pun dari internet saat dipakai.

### Perintah lain

| Perintah | Guna |
|---|---|
| `npm run dev` | Server pengembangan di <http://localhost:5173>, muat ulang otomatis saat kode berubah |
| `npm run build` | Cek tipe lalu membuat versi produksi di folder `dist/` |
| `npm run preview` | Menjalankan hasil `build` di <http://localhost:4173> |
| `npm run typecheck` | Hanya cek tipe TypeScript |
| `npm test` | Menjalankan tes unit (Vitest) |

Kamera hanya diizinkan browser pada `localhost` atau `https`, jadi buka dari laptop yang sama. Untuk dipakai dari HP di jaringan yang sama, perlu `https` (misalnya lewat `vite --host` plus sertifikat lokal); itu di luar cakupan versi ini.

## Alur pemakaian

1. **Home**: klik **Take photo**.
2. **Frame**: pilih satu dari tujuh frame, klik **Use this frame**. Di HP, pratinjau baru muncul dari bawah setelah satu frame diketuk. Tarik turun panelnya untuk melihat frame lain dulu.
3. **Camera**: klik **Take photo**. Angka besar 3, 2, 1 muncul di tengah gambar kamera, masing-masing satu detik. Setelah angka 1, foto diambil dan gambar kamera (bukan seluruh layar) berkedip putih sebentar. Ini berjalan tiga kali dengan jeda sekitar satu detik, dan kotak foto di strip terisi satu per satu. Foto adalah bagian landscape 4:3 di tengah tampilan kamera, di dalam empat tanda sudut; bagian yang pudar tidak ikut terfoto. Pratinjau kamera depan dicerminkan, foto yang disimpan tidak.
   - **Putar kamera**: di HP dan tablet ada tombol bulat bergambar kamera di baris bawah, di ujung kanan, untuk pindah antara kamera depan dan belakang. Kamera belakang tidak dicerminkan. Di laptop tombol ini tidak muncul, karena webcam tidak punya sisi belakang.
   - **Flash**: tombol petir hanya muncul saat kamera belakang dipakai dan HP-nya punya lampu yang boleh dinyalakan browser (Chrome dan Samsung Internet di Android, iPhone mulai iOS 17.4; Firefox belum bisa). Kalau dinyalakan, lampu menyala pada hitungan terakhir, satu detik sebelum foto, lalu mati begitu foto diambil.
   - Pilihan kamera dan flash tetap tersimpan saat ganti frame, dan kembali ke kamera depan tanpa flash di halaman depan.
4. **Result**: kedua strip keluar pelan dari mesin cetak kecil (sekitar 6 detik), lalu muncul tiga tombol. **Save** mengunduh satu gambar PNG berisi kedua strip yang menempel rapat tanpa pinggiran (3200 x 3200, tiap strip 1600 x 3200, nama berkas `recezzcam-<waktu>.png`). **Share** membuka menu berbagi HP atau laptop dengan gambar yang sama; kalau browser tidak punya menu berbagi, gambarnya disalin ke papan klip supaya bisa ditempel di chat. **Home** kembali ke halaman depan dan menghapus foto dari memori.
5. Logo **RecezzCam** di kiri atas juga kembali ke awal dari layar mana pun, dan tombol Back browser mundur satu layar. Foto hanya ada di memori dan dibuang saat kembali ke awal.

Kalau tidak ada wajah yang terbaca di ketiga foto, strip karikatur diganti pesan "No face found" dan tombol **Try again**. Kalau karikatur belum jadi setelah 60 detik (misalnya internet lambat saat kunjungan pertama), strip foto asli tetap keluar dan bisa disimpan.

## Cara kerja karikatur

Semuanya berjalan di browser, tanpa server dan tanpa internet:

1. **Pembaca foto** ([src/lib/vision/](src/lib/vision/)) memakai tiga model MediaPipe (titik wajah, pengenal isyarat tangan, dan pemisah bagian tubuh) di dalam Web Worker. Dari situ dibaca: letak dan ukuran wajah, kemiringan dan arah hadap kepala, ekspresi, warna kulit, rambut (warna, panjang, tekstur, poni) atau hijab/topi beserta warnanya, kacamata, warna baju (utama dan aksen, polos/garis/motif/berlapis), dan isyarat tangan. Warna diukur dari piksel foto dalam ruang warna OKLab sehingga warna baju karikatur sama dengan baju yang dikenakan.
2. **Perapian** ([src/lib/caricature/evenOut.ts](src/lib/caricature/evenOut.ts)): bila lebih dari satu orang, semua kepala dibuat sama besar dan hampir sejajar supaya satu tema, kelompok ditempatkan di tengah dan dirapatkan walau di foto berdiri berjauhan, dan tampilan satu orang yang sama dijaga tetap konsisten di ketiga foto.
3. **Mesin gambar** ([src/lib/caricature/](src/lib/caricature/)) menggambar gaya karikatur dari acuan di folder `karikatur referensi` (bentuk mata, hidung, mulut) di atas latar putih polos pada kanvas landscape 1200 x 900, sebentuk dengan fotonya. Badan terpotong di tempat yang sama dengan foto: foto sampai dada menghasilkan karikatur sampai dada. Tangan yang menggantung baru digambar, lengkap berjari, kalau fotonya sampai ke pinggul. Gaya di foto ikut digambar: isyarat tangan (peace, melambai, jempol, menunjuk, love, kepalan, OK, telepon, bentuk L, finger heart), hati dengan dua tangan, salam, jari di bibir, tangan di pipi atau dagu, serta senyum, manyun, cemberut, lidah keluar dan kedipan.

Hasilnya adalah karikatur yang lucu dan "mirip secara ciri" (warna, rambut, hijab, kacamata, ekspresi, pose), bukan potret yang persis sama dengan wajah orangnya. Mesin gambar dibuat sebagai modul terpisah dengan kontrak di [src/types.ts](src/types.ts), sehingga kelak bisa diganti model AI generatif tanpa menyentuh bagian lain.

## Struktur folder

```
index.html                  halaman utama
public/
  frames/preview/*.webp     7 frame untuk layar (640 x 1280)
  frames/print/*.webp       7 frame untuk berkas simpanan (1600 x 3200), jendela foto transparan
  models/                   3 model MediaPipe (dipakai lokal)
  mediapipe/                runtime WebAssembly MediaPipe (disalin saat npm install)
  samples/                  foto dan karikatur contoh untuk kalimat pembuka
scripts/copy-mediapipe.mjs  disalin otomatis oleh postinstall
src/
  main.tsx, App.tsx         titik masuk dan alur layar (home -> frame -> camera -> result)
  config.ts                 angka-angka yang bisa diatur (jumlah foto, lama hitungan, ukuran)
  types.ts                  kontrak data antara kamera, pembaca foto, mesin gambar, dan UI
  data/frames.ts            daftar frame dan letak jendela fotonya
  styles/                   token desain (warna, font, ukuran) dan gaya global
  components/               Logo, Header, Button, Icon, PhotoStrip
  screens/                  HomeScreen, FrameScreen, CameraScreen, ResultScreen (+ CSS Module)
  hooks/                    useSteps (alur layar dan tombol Back), useCamera, usePhotoSession (hitungan, lampu flash dan pengambilan foto), usePageHidden,
                            useCaricatures, useKeepsake (gambar untuk Save dan Share), useDragDown, usePhoneLayout
  lib/camera/               membuka kamera depan atau belakang, menyalakan lampunya, memotong bagian 4:3 dari video
                            dan mengubah kanvas jadi berkas
  lib/vision/               pembaca foto (MediaPipe di Web Worker)
  lib/caricature/           mesin gambar karikatur + perapian
  lib/strip/                menyusun gambar berisi kedua strip, menyimpan dan membagikannya
tests/                      tes unit (Vitest) dan fixture adegan
```

## Mengubah hal-hal umum

- **Jumlah foto, lama hitungan, lama strip naik, ukuran foto**: [src/config.ts](src/config.ts).
- **Frame**: taruh gambar baru di `public/frames/preview` (640 x 1280) dan `public/frames/print` (1600 x 3200, tiga jendela foto landscape sekitar 4:3, transparan), lalu daftarkan di [src/data/frames.ts](src/data/frames.ts) beserta posisi jendela fotonya dalam ruang 800 x 1600.
- **Warna dan font**: [src/styles/tokens.css](src/styles/tokens.css). Ukuran mengikuti variabel `--u` (1 piksel desain) sehingga tampilan menyesuaikan layar laptop maupun HP.
- **Teks antarmuka**: langsung di komponen dan layar di `src/screens` dan `src/components`.

## Hosting di Vercel

Versi daring: <https://recezz-cam.vercel.app> (proyek Vercel `recezz-cam`; pengaturannya ada di `.vercel/project.json`). Deploy ulang setelah mengubah kode:

```bash
npx vercel@latest login        # sekali saja, setujui di browser
npx vercel@latest deploy --prod
```

Vercel menjalankan `npm install` dan `npm run build` di servernya, lalu menyajikan folder `dist/`. Berkas yang tidak ikut diunggah ada di `.vercelignore` (folder acuan karikatur, harness pengembangan, `node_modules`, `dist`). `.env.local` dibuat otomatis oleh Vercel CLI dan berisi token lokal; jangan dibagikan.

## Privasi

Foto, hasil pembacaan, dan karikatur hanya ada di memori browser dan hilang saat kembali ke awal atau halaman ditutup. Tidak ada yang dikirim ke server; permintaan ke alamat selain `localhost` diblokir ([src/lib/vision/localOnly.ts](src/lib/vision/localOnly.ts)), termasuk statistik pemakaian bawaan MediaPipe.

## Kalau ada masalah

- **"The camera is blocked"**: klik ikon kamera di bilah alamat, izinkan, lalu klik **Try again**.
- **"No camera found"**: pastikan webcam tersambung dan tidak dinonaktifkan di pengaturan sistem.
- **"Another app is using the camera"**: tutup Zoom, Teams, atau aplikasi lain yang memakai kamera.
- **Tombol flash tidak muncul di kamera belakang**: browser atau lensa itu tidak memberi akses ke lampu. Coba Chrome di Android, atau perbarui iPhone ke iOS 17.4 atau lebih baru.
- **Karikatur lama digambar**: model (±42 MB) dimuat saat halaman dibuka; di `localhost` hanya beberapa detik, tetapi dari internet pada kunjungan pertama bisa setengah menit tergantung koneksi (kunjungan berikutnya memakai cache browser). Kalau foto diambil sebelum model siap, tulisan "Drawing your caricature" menunggu sampai model selesai dimuat.
- **`npm install` gagal**: pastikan Node.js 22+ (`node -v`), hapus `node_modules` lalu ulangi.
