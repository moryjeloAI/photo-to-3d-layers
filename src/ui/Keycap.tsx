export function Keycap({ children, subtle = false }: { children: string; subtle?: boolean }) {
  return (
    <kbd
      className={`font-mono-num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[6px] border px-1 text-[10px] leading-none font-medium ${
        subtle ? 'opacity-55' : 'opacity-90'
      }`}
      style={{
        background: 'var(--glass-in)',
        borderColor: 'var(--stroke-2)',
        color: 'inherit',
      }}
    >
      {children}
    </kbd>
  );
}
