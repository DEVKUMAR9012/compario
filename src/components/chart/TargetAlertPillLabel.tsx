import { formatInr } from './chartFormat';

interface AlertLabelProps {
  viewBox?: { x?: number; y?: number; width?: number; height?: number };
  price: number;
}

export function TargetAlertPillLabel({ viewBox, price }: AlertLabelProps) {
  const labelText = `Alert ${formatInr(price)}`;
  const pillWidth = Math.max(88, Math.round(labelText.length * 6.3 + 18));
  const minX = (viewBox?.x ?? 0) + 6;
  const x = Math.max(minX, (viewBox?.x ?? 0) + (viewBox?.width ?? 0) - pillWidth - 22);
  const y = Math.max(4, (viewBox?.y ?? 0) - 24);
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect
        x={0}
        y={0}
        width={pillWidth}
        height={21}
        rx={6}
        fill="#FFFBEB"
        stroke="#FCD34D"
        strokeWidth={1}
      />
      <text
        x={pillWidth / 2}
        y={14}
        textAnchor="middle"
        fill="#B45309"
        fontSize={10}
        fontWeight={700}
        fontFamily="inherit"
      >
        {labelText}
      </text>
    </g>
  );
}
