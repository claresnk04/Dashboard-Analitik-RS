import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'outline';
export type ButtonSize = 'md' | 'sm' | 'icon';

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isActive?: boolean;
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    '!border-emerald-600 !bg-emerald-600 !text-white hover:!bg-emerald-700 active:!bg-white active:!text-emerald-700',
  outline:
    '!border-emerald-600 !bg-white !text-emerald-700 hover:!bg-emerald-50 active:!bg-emerald-600 active:!text-white',
  secondary:
    '!border-slate-200 !bg-slate-100 !text-slate-700 hover:!bg-slate-200 active:!bg-white',
  danger:
    '!border-rose-600 !bg-rose-600 !text-white hover:!bg-rose-700 active:!bg-white active:!text-rose-700',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: '!h-11 !px-4 !py-2.5 !text-base',
  sm: '!h-10 !px-3.5 !py-2 !text-base !gap-1.5',
  icon: '!h-9 !w-9 !p-0 !gap-0',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      isActive = false,
      className = '',
      children,
      ...props
    },
    ref
  ) => (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border text-base font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${
        isActive ? '!border-emerald-600 !bg-white !text-emerald-700 ring-2 ring-emerald-200' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  )
);

Button.displayName = 'Button';
