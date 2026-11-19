const paths: Record<string, string> = {
  home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  layers: 'm12 2 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 17l9 5 9-5',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2zM16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  box: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
  card: 'M3 5h18v14H3zM3 10h18m-14 5h4',
  basket: 'M3 8h18l-2 12H5zM8 8V6a4 4 0 0 1 8 0v2M9 12v4m6-4v4',
  factory: 'M3 21V10l6-4v5l5-4v4l4-3V3h3v18H3zM7 15h2m3 0h2m3 0h1M7 18h2m3 0h2m3 0h1',
  truck: 'M3 5h12v12H3zM15 8h3l3 4v5h-6M8 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  pin: 'M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 0 1 16 0zM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  pie: 'M21 12A9 9 0 1 1 12 3v9zM15 3v6h6a8 8 0 0 0-6-6z',
  message: 'M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5A9 9 0 1 1 21 11.5z',
  team: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm4-4a4 4 0 0 1 0 8',
  megaphone: 'M3 11h4l13-6v14L7 14H3zM7 14l2 6',
  clipboard: 'M9 4H5v17h14V4h-4M9 2h6v5H9zM8 11h8m-8 4h8',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  key: 'M13 14a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm3-1 5 5-2 2-2-2-2 2-2-2 2-2',
  puzzle: 'M3 10V4h6a3 3 0 1 1 6 0h5v6a3 3 0 1 1 0 6v5h-6a3 3 0 1 0-6 0H3v-6a3 3 0 1 0 0-5z',
  headset: 'M3 14v-3a9 9 0 0 1 18 0v4a5 5 0 0 1-5 5h-3m-10-8h4v6H3zm14 0h4v6h-4z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM9 8a3 3 0 0 1 6 1c0 2-3 2-3 4m0 4h.01',
  settings:
    'm10 2 4 0 1 3 3 1 3 3-1 3 1 3-3 3-3 1-1 3h-4l-1-3-3-1-3-3 1-3-1-3 3-3 3-1zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-1 5 5 5',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9zm-8 12a2 2 0 0 0 4 0',
  inbox: 'm3 14 3-9h12l3 9v5H3zM3 14h5l2 2h4l2-2h5',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5h2',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h8',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  down: 'm7 10 5 5 5-5',
  right: 'm10 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  sort: 'm9 9 3-3 3 3m-6 6 3 3 3-3',
  trend: 'm3 18 7-7 4 4 7-9m-5 0h5v5',
  menu: 'M3 6h18M3 12h18M3 18h18',
};

export function Icon({ name, size = 17 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Avatar() {
  return (
    <span className="avatar" aria-hidden="true">
      <svg viewBox="0 0 36 36" fill="currentColor">
        <circle cx="18" cy="13" r="7" />
        <ellipse cx="18" cy="32" rx="13" ry="12" />
      </svg>
    </span>
  );
}
