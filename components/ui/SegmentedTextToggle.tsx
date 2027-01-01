import React from 'react';
import { motion } from 'motion/react';
import { RADIUS_TOKENS } from '../../types';
import { SurfaceBorderTokens } from './Primitives';

export interface TextToggleOption<T extends string> {
  id: T;
  label: string;
}

interface SegmentedTextToggleProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: [TextToggleOption<T>, TextToggleOption<T>];
  className?: string;
}

export const SegmentedTextToggle = <T extends string>({
  value,
  onChange,
  options,
  className = "",
}: SegmentedTextToggleProps<T>) => {
  const isFirst = value === options[0].id;
  const hasCustomWidth = /\bw-/.test(className);
  const hasCustomHeight = /\bh-/.test(className);
  const defaultDimensions = `${hasCustomWidth ? '' : 'w-[198px]'} ${hasCustomHeight ? '' : 'h-9'}`.trim();

  return (
    <div className={`flex items-center ${SurfaceBorderTokens.recessedWell} overflow-hidden relative select-none ${defaultDimensions} ${RADIUS_TOKENS.toggle} ${className}`}>
      {/* Sliding Active Badge */}
      <motion.div
        className="absolute top-0 left-0 w-1/2 h-full bg-zinc-800"
        initial={false}
        animate={{ 
          x: isFirst ? '0%' : '100%',
          borderRadius: isFirst ? "11px 0px 0px 11px" : "0px 11px 11px 0px"
        }}
        transition={{ type: 'spring', stiffness: 480, damping: 38 }}
      />
      <button
        type="button"
        onClick={() => onChange(options[0].id)}
        className={`w-1/2 h-full flex items-center justify-center transition-colors relative z-10 active:scale-95 text-[11px] uppercase tracking-wider font-semibold outline-none focus:outline-none ${
          isFirst ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
        }`}
      >
        {options[0].label}
      </button>
      <button
        type="button"
        onClick={() => onChange(options[1].id)}
        className={`w-1/2 h-full flex items-center justify-center transition-colors relative z-10 active:scale-95 text-[11px] uppercase tracking-wider font-semibold outline-none focus:outline-none ${
          !isFirst ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
        }`}
      >
        {options[1].label}
      </button>
    </div>
  );
};
