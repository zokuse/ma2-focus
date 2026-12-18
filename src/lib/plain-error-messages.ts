export interface PlainLanguageError {
  title: string;
  explanation: string;
  actionHint: string;
  technicalDetail: string;
}

export function translateTelnetErrorToPlainLanguage(
  rawError: string,
): PlainLanguageError {
  const lower = rawError.toLowerCase();

  if (lower.includes("remote commandline disabled")) {
    return {
      title: "Telnet Belum Diaktifkan di grandMA2",
      explanation:
        "Konsol grandMA2 saat ini menolak koneksi jarak jauh karena fitur Telnet Command Line dimatikan.",
      actionHint:
        "Di grandMA2, buka Setup › Console › Global Settings › Remotes, lalu aktifkan Telnet Login.",
      technicalDetail: rawError,
    };
  }

  if (
    lower.includes("login failed") ||
    lower.includes("login incorrect") ||
    lower.includes("no login")
  ) {
    return {
      title: "Username atau Password Telnet Salah",
      explanation:
        "Akun Telnet yang dipakai pada profil koneksi ditolak oleh konsol grandMA2.",
      actionHint:
        "Periksa ulang username dan password di profil koneksi (bawaan pabrik grandMA2 biasanya administrator / admin).",
      technicalDetail: rawError,
    };
  }

  if (lower.includes("error #14") || lower.includes("object does not exist")) {
    return {
      title: "Executor atau Objek Tidak Ditemukan",
      explanation:
        "Tombol atau fader yang ditekan merujuk ke executor, sequence, atau fixture yang belum ada di showfile saat ini.",
      actionHint:
        "Pastikan nomor executor/fixture tersedia di showfile grandMA2 yang sedang dibuka, atau ubah mapping kontrol.",
      technicalDetail: rawError,
    };
  }

  if (lower.includes("lua denied") || lower.includes("lua runtime error")) {
    return {
      title: "Akun Tidak Punya Izin Tombol Konsol (Lua)",
      explanation:
        "Akun Telnet yang masuk tidak diizinkan menjalankan perintah hardkey atau encoder konsol.",
      actionHint:
        "Gunakan akun user grandMA2 dengan hak Program atau Admin (bukan Guest atau Playback saja).",
      technicalDetail: rawError,
    };
  }

  if (lower.includes("reconnecting")) {
    return {
      title: "Sedang Menyambungkan Ulang ke Konsol",
      explanation:
        "Koneksi ke grandMA2 sempat terputus sehingga perintah sementara ditahan agar show tidak kacau.",
      actionHint:
        "Tunggu beberapa detik hingga status berubah menjadi Terhubung, lalu tekan kontrol lagi.",
      technicalDetail: rawError,
    };
  }

  if (
    lower.includes("econnrefused") ||
    lower.includes("etimedout") ||
    lower.includes("disconnected") ||
    lower.includes("failed")
  ) {
    return {
      title: "Konsol grandMA2 Belum Terhubung",
      explanation:
        "Perintah tidak dikirim karena sesi Telnet ke konsol sedang terputus atau alamat IP tidak dapat dijangkau.",
      actionHint:
        "Pastikan laptop/tablet berada di jaringan yang sama dengan grandMA2, port 30000 terbuka, lalu klik Hubungkan.",
      technicalDetail: rawError,
    };
  }

  return {
    title: "Perintah Tidak Dapat Dijalankan",
    explanation:
      "Terjadi kendala saat mengirim atau memproses perintah ke konsol grandMA2.",
    actionHint:
      "Periksa status koneksi dan format perintah pada mapping kontrol sebelum mencoba lagi.",
    technicalDetail: rawError,
  };
}
