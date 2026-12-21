// 内置示例图片（SVG data URL）：模拟“今天学到不定积分”的手写笔记照片。
// 用途：让用户在未上传自己的照片前，就能看到“拍照解析”的完整效果。
// 该图片是项目内置演示素材，不是任何教材/真题的翻拍。
function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

export const DEMO_NOTE_IMAGE_DATA_URL = svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <rect width="900" height="620" fill="#fbf8ef"/>
  <g stroke="#dfe6ea" stroke-width="1">
    ${Array.from({ length: 14 }, (_, i) => `<line x1="40" y1="${70 + i * 38}" x2="860" y2="${70 + i * 38}"/>`).join('')}
  </g>
  <g font-family="'Segoe Print','Comic Sans MS','Microsoft YaHei',sans-serif" fill="#1d2a33">
    <text x="52" y="60" font-size="26" font-weight="700">今天学到：不定积分 · 分部积分</text>
    <text x="60" y="122" font-size="24">∫ x·eˣ dx = ?</text>
    <text x="60" y="164" font-size="22">令 u = x，dv = eˣ dx  →  du = dx，v = eˣ</text>
    <text x="60" y="206" font-size="22">原式 = x·eˣ − ∫ eˣ dx</text>
    <text x="60" y="248" font-size="22">     = x·eˣ − eˣ + C</text>
    <text x="60" y="290" font-size="22">     = (x − 1)eˣ + C</text>
    <text x="60" y="346" font-size="21" fill="#a3312a">卡住 1：为什么 u 要选 x，而不是 eˣ？</text>
    <text x="60" y="386" font-size="21" fill="#a3312a">卡住 2：∫ x·ln x dx 时 u、dv 又怎么选？</text>
    <text x="60" y="440" font-size="20">自己写：分部积分 ∫u dv = uv − ∫v du</text>
    <text x="60" y="480" font-size="20">易错：忘记 +C；定积分时忘记换上下限</text>
    <text x="60" y="540" font-size="18" fill="#6b757c">（内置演示笔记，非教材或真题翻拍）</text>
  </g>
  <rect x="52" y="300" width="660" height="110" rx="6" fill="none" stroke="#e2b65c" stroke-width="2" stroke-dasharray="8 6"/>
</svg>`);
