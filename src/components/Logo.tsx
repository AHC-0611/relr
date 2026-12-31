/** RELR "Talking house" mark: a house that is also a speech bubble. */
export function LogoMark({ size = 28, fill = "#b4462f", line = "#ffffff" }: { size?: number; fill?: string; line?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M9 28 L32 9 L55 28 V48 H27 L16 57 V48 H9 Z" fill={fill} stroke={fill} strokeWidth="2" strokeLinejoin="round" />
      <path d="M20 32 H44 M20 40 H36" stroke={line} strokeWidth="4.5" strokeLinecap="round" />
    </svg>
  );
}
