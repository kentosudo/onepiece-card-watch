/** アプリのアイコン（黒地に赤い丸と白い「¥」。画像ファイルを持たずコードで描く） */
export function IconArt({ size }: { size: number }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0a0a" }}>
      <div
        style={{
          width: size * 0.74, height: size * 0.74, borderRadius: "50%", background: "#dc2626",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "#fff", fontSize: size * 0.42, fontWeight: 700,
        }}
      >
        ¥
      </div>
    </div>
  );
}
