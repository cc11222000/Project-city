import React from 'react';
import { BUILDING_SPEC_MAP, BuildingModelType, BuildingStatus } from '../types/projectCity';

interface BuildingPreviewSvgProps {
  modelType: BuildingModelType;
  status: BuildingStatus;
  size?: number;
  className?: string;
}

/**
 * Crisp matte isometric miniature preview matching the 6 building designs × 4 statuses.
 * Keeps mobile browsers safely within a single WebGL context while syncing 1:1 with the 3D city.
 */
export const BuildingPreviewSvg: React.FC<BuildingPreviewSvgProps> = ({
  modelType,
  status,
  size = 116,
  className = '',
}) => {
  const spec = BUILDING_SPEC_MAP[modelType];

  if (status === 'ready') {
    return (
      <svg width={size} height={size} viewBox="0 0 140 120" className={className} aria-label="準備開工預定地">
        {/* Beige pad */}
        <polygon points="70,104 20,78 70,52 120,78" fill="#E6DAC6" />
        <polygon points="70,98 24,74 70,50 116,74" fill="#F2E9DA" />
        {/* Orange-white caution tape */}
        <polyline
          points="32,68 70,48 108,68 70,88 32,68"
          fill="none"
          stroke="#E59A6B"
          strokeWidth="3.5"
          strokeDasharray="6 4"
        />
        {/* Corner posts */}
        {[
          [32, 68],
          [70, 48],
          [108, 68],
          [70, 88],
        ].map(([x, y], idx) => (
          <g key={idx}>
            <line x1={x} y1={y - 12} x2={x} y2={y + 4} stroke="#D5C5AE" strokeWidth="4" strokeLinecap="round" />
            <circle cx={x} cy={y - 12} r="3" fill="#E59A6B" />
          </g>
        ))}
        {/* Signboard */}
        <rect x="44" y="42" width="52" height="30" rx="6" fill="#F6F0E4" stroke="#9BB5A6" strokeWidth="3" />
        <line x1="56" y1="72" x2="56" y2="82" stroke="#C4A47E" strokeWidth="4" />
        <line x1="84" y1="72" x2="84" y2="82" stroke="#C4A47E" strokeWidth="4" />
        <text x="70" y="61" textAnchor="middle" fill="#4B5952" fontSize="11" fontWeight="700">
          準備開工
        </text>
      </svg>
    );
  }

  if (status === 'started') {
    return (
      <svg width={size} height={size} viewBox="0 0 140 120" className={className} aria-label="開工基礎">
        <polygon points="70,104 20,78 70,52 120,78" fill="#D5D2C8" />
        {/* Foundation walls */}
        <polygon points="36,72 70,54 104,72 104,56 70,38 36,56" fill="#EFE6D8" stroke="#DDD1BF" strokeWidth="1.5" />
        <polygon points="36,72 70,90 70,74 36,56" fill="#E5DAC9" />
        <polygon points="70,90 104,72 104,56 70,74" fill="#DDD0BC" />
        {/* Terracotta brick stack */}
        <rect x="64" y="54" width="16" height="8" rx="2" fill="#E29362" />
        <rect x="58" y="60" width="16" height="8" rx="2" fill="#D78454" />
        <rect x="70" y="60" width="16" height="8" rx="2" fill="#E69C6C" />
        {/* Rebar rods */}
        <line x1="38" y1="44" x2="38" y2="56" stroke="#8C969E" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="70" y1="26" x2="70" y2="38" stroke="#8C969E" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="102" y1="44" x2="102" y2="56" stroke="#8C969E" strokeWidth="2.5" strokeLinecap="round" />
        {/* Traffic cone & barricade */}
        <polygon points="94,94 100,78 106,94" fill="#EA8D57" />
        <rect x="34" y="76" width="24" height="8" rx="2" fill="#E59A6B" stroke="#FAF6EE" strokeWidth="1.5" />
      </svg>
    );
  }

  if (status === 'construction') {
    return (
      <svg width={size} height={size} viewBox="0 0 140 120" className={className} aria-label="施工中建築">
        <polygon points="70,104 20,78 70,52 120,78" fill="#CED6C8" />
        {/* 4 sage concrete columns */}
        <rect x="36" y="42" width="10" height="38" rx="3" fill="#B9C9B6" />
        <rect x="64" y="28" width="10" height="44" rx="3" fill="#AEC0AA" />
        <rect x="92" y="42" width="10" height="38" rx="3" fill="#B9C9B6" />
        {/* Sand pile */}
        <polygon points="54,78 68,62 82,78" fill="#E8CCA2" />
        {/* Yellow-orange tower crane */}
        <rect x="82" y="24" width="8" height="62" rx="2" fill="#E5A65A" />
        <rect x="50" y="20" width="46" height="8" rx="3" fill="#E8AE66" />
        <line x1="58" y1="28" x2="58" y2="44" stroke="#6E757C" strokeWidth="2" />
        <rect x="50" y="44" width="16" height="11" rx="2" fill="#EFE7D9" />
        {/* Cone */}
        <polygon points="96,95 102,80 108,95" fill="#EA8D57" />
      </svg>
    );
  }

  // Completed previews tailored for each of the 6 models
  return (
    <svg width={size} height={size} viewBox="0 0 140 120" className={className} aria-label={spec.name}>
      <polygon points="70,106 20,80 70,54 120,80" fill="#ECE6DA" />
      {modelType === 'house_orange' ? (
        <g>
          <polygon points="36,78 70,96 70,58 36,42" fill={spec.wallColor} />
          <polygon points="70,96 104,78 104,42 70,58" fill="#E4DAC7" />
          <polygon points="30,44 70,18 110,44 70,62" fill={spec.roofColor} />
          <rect x="46" y="64" width="12" height="14" rx="2" fill="#7DA2B8" />
          <rect x="80" y="64" width="12" height="14" rx="2" fill="#7DA2B8" />
          <rect x="64" y="74" width="12" height="18" rx="2" fill="#E59A6B" />
        </g>
      ) : modelType === 'stepped_blue' ? (
        <g>
          <rect x="30" y="66" width="80" height="28" rx="6" fill={spec.wallColor} stroke="#E2D8C6" />
          <rect x="42" y="46" width="56" height="24" rx="5" fill={spec.wallColor} stroke="#E2D8C6" />
          <rect x="54" y="28" width="32" height="22" rx="5" fill={spec.wallColor} stroke="#E2D8C6" />
          <rect x="52" y="22" width="36" height="10" rx="4" fill={spec.roofColor} />
          <rect x="64" y="76" width="12" height="18" rx="2" fill={spec.accentColor} />
          <rect x="40" y="74" width="14" height="11" rx="2" fill="#85AAC2" />
          <rect x="86" y="74" width="14" height="11" rx="2" fill="#85AAC2" />
          <rect x="54" y="53" width="12" height="10" rx="2" fill="#85AAC2" />
          <rect x="74" y="53" width="12" height="10" rx="2" fill="#85AAC2" />
        </g>
      ) : modelType === 'tower_sage' ? (
        <g>
          <rect x="50" y="22" width="40" height="74" rx="7" fill={spec.wallColor} stroke="#D9E0D4" />
          <rect x="48" y="16" width="44" height="10" rx="4" fill={spec.roofColor} />
          {[32, 48, 64].map((y) => (
            <g key={y}>
              <rect x="56" y={y} width="10" height="10" rx="2" fill="#85AAC2" />
              <rect x="74" y={y} width="10" height="10" rx="2" fill="#85AAC2" />
            </g>
          ))}
          <rect x="64" y="78" width="12" height="18" rx="2" fill="#E59A6B" />
        </g>
      ) : modelType === 'lshape_olive' ? (
        <g>
          <rect x="34" y="34" width="32" height="60" rx="6" fill={spec.wallColor} stroke="#DFD7C8" />
          <rect x="32" y="28" width="36" height="10" rx="4" fill="#8FA385" />
          <rect x="58" y="52" width="48" height="42" rx="6" fill="#EDE6D8" stroke="#DFD7C8" />
          <rect x="56" y="46" width="52" height="10" rx="4" fill={spec.roofColor} />
          <rect x="42" y="44" width="14" height="10" rx="2" fill="#85AAC2" />
          <rect x="42" y="60" width="14" height="10" rx="2" fill="#85AAC2" />
          <rect x="84" y="62" width="14" height="10" rx="2" fill="#85AAC2" />
          <rect x="68" y="76" width="12" height="18" rx="2" fill="#E59A6B" />
        </g>
      ) : modelType === 'shop_arch' ? (
        <g>
          <rect x="30" y="48" width="80" height="46" rx="7" fill={spec.wallColor} stroke="#E2D8C6" />
          <rect x="28" y="40" width="84" height="12" rx="5" fill={spec.roofColor} />
          <path d="M44 94 V72 A11 11 0 0 1 66 72 V94 Z" fill={spec.accentColor} />
          <rect x="74" y="62" width="26" height="18" rx="3" fill="#85AAC2" />
        </g>
      ) : (
        <g>
          {/* apartment_teal */}
          <rect x="38" y="24" width="64" height="72" rx="7" fill={spec.wallColor} stroke="#E2D8C6" />
          <rect x="36" y="18" width="68" height="12" rx="5" fill={spec.roofColor} />
          {[36, 54, 72].map((y) => (
            <g key={y}>
              <rect x="46" y={y} width="14" height="11" rx="2" fill="#85AAC2" />
              <rect x="64" y={y} width="12" height="11" rx="2" fill={y === 72 ? '#8AB0AD' : '#85AAC2'} />
              <rect x="80" y={y} width="14" height="11" rx="2" fill="#85AAC2" />
            </g>
          ))}
        </g>
      )}
    </svg>
  );
};
