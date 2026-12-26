import type { SVGProps } from 'react';

export function PrevChapterIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <line x1="2.5" x2="2.5" y1="6" y2="18" />
      <polygon points="13 6 6 12 13 18 13 6" />
      <polygon points="22 6 15 12 22 18 22 6" />
    </svg>
  );
}

export function NextChapterIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <polygon points="2 6 9 12 2 18 2 6" />
      <polygon points="11 6 18 12 11 18 11 6" />
      <line x1="21.5" x2="21.5" y1="6" y2="18" />
    </svg>
  );
}
