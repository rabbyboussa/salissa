import qrcode from 'qrcode-generator';

export interface QrShape {
  /** Côté du carré, marge comprise (unités du viewBox). */
  size: number;
  /** Contour de tous les modules sombres, à tracer en noir sur fond blanc. */
  path: string;
}

/** QR code calculé sur l'appareil (aucun service extérieur : le jeton d'invitation ne le quitte pas). */
export function qrShape(text: string, margin = 2): QrShape {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (code.isDark(row, col)) path += `M${col + margin} ${row + margin}h1v1h-1z`;
    }
  }
  return { size: count + margin * 2, path };
}
