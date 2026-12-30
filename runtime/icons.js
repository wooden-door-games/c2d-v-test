// icons.js — Official Tabler Icons (v3) inline vector engine for COAL 2D
// Auto-synced with @tabler/icons outline & filled SVG paths (zero external dependencies)
(function (global) {
  const TABLER_OUTLINE = {
  "pointer": "<path d=\"M7.904 17.563a1.2 1.2 0 0 0 2.228 .308l2.09 -3.093l4.907 4.907a1.067 1.067 0 0 0 1.509 0l1.047 -1.047a1.067 1.067 0 0 0 0 -1.509l-4.907 -4.907l3.113 -2.09a1.2 1.2 0 0 0 -.309 -2.228l-13.582 -3.904l3.904 13.563\" />",
  "arrows-move": "<path d=\"M18 9l3 3l-3 3\" /> <path d=\"M15 12h6\" /> <path d=\"M6 9l-3 3l3 3\" /> <path d=\"M3 12h6\" /> <path d=\"M9 18l3 3l3 -3\" /> <path d=\"M12 15v6\" /> <path d=\"M15 6l-3 -3l-3 3\" /> <path d=\"M12 3v6\" />",
  "arrows-maximize": "<path d=\"M16 4l4 0l0 4\" /> <path d=\"M14 10l6 -6\" /> <path d=\"M8 20l-4 0l0 -4\" /> <path d=\"M4 20l6 -6\" /> <path d=\"M16 20l4 0l0 -4\" /> <path d=\"M14 14l6 6\" /> <path d=\"M8 4l-4 0l0 4\" /> <path d=\"M4 4l6 6\" />",
  "rotate-clockwise": "<path d=\"M4.05 11a8 8 0 1 1 .5 4m-.5 5v-5h5\" />",
  "layout-collage": "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\" /> <path d=\"M10 4l4 16\" /> <path d=\"M12 12l-8 2\" />",
  "hammer": "<path d=\"M11.414 10l-7.383 7.418a2.091 2.091 0 0 0 0 2.967a2.11 2.11 0 0 0 2.976 0l7.407 -7.385\" /> <path d=\"M18.121 15.293l2.586 -2.586a1 1 0 0 0 0 -1.414l-7.586 -7.586a1 1 0 0 0 -1.414 0l-2.586 2.586a1 1 0 0 0 0 1.414l7.586 7.586a1 1 0 0 0 1.414 0\" />",
  "palette": "<path d=\"M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25\" /> <path d=\"M7.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M11.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M15.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" />",
  "player-play": "<path d=\"M7 4v16l13 -8l-13 -8\" />",
  "player-pause": "<path d=\"M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12\" /> <path d=\"M14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12\" />",
  "player-stop": "<path d=\"M5 7a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -10\" />",
  "map-pin": "<path d=\"M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\" /> <path d=\"M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0\" />",
  "world": "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\" /> <path d=\"M3.6 9h16.8\" /> <path d=\"M3.6 15h16.8\" /> <path d=\"M11.5 3a17 17 0 0 0 0 18\" /> <path d=\"M12.5 3a17 17 0 0 1 0 18\" />",
  "maximize": "<path d=\"M4 8v-2a2 2 0 0 1 2 -2h2\" /> <path d=\"M4 16v2a2 2 0 0 0 2 2h2\" /> <path d=\"M16 4h2a2 2 0 0 1 2 2v2\" /> <path d=\"M16 20h2a2 2 0 0 0 2 -2v-2\" />",
  "sun": "<path d=\"M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0\" /> <path d=\"M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7\" />",
  "moon": "<path d=\"M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008\" />",
  "hierarchy-2": "<path d=\"M10 3h4v4h-4l0 -4\" /> <path d=\"M3 17h4v4h-4l0 -4\" /> <path d=\"M17 17h4v4h-4l0 -4\" /> <path d=\"M7 17l5 -4l5 4\" /> <path d=\"M12 7l0 6\" />",
  "adjustments-horizontal": "<path d=\"M12 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M4 6l8 0\" /> <path d=\"M16 6l4 0\" /> <path d=\"M6 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M4 12l2 0\" /> <path d=\"M10 12l10 0\" /> <path d=\"M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M4 18l11 0\" /> <path d=\"M19 18l1 0\" />",
  "terminal-2": "<path d=\"M8 9l3 3l-3 3\" /> <path d=\"M13 15l3 0\" /> <path d=\"M3 6a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -12\" />",
  "bug": "<path d=\"M9 9v-1a3 3 0 0 1 6 0v1\" /> <path d=\"M8 9h8a6 6 0 0 1 1 3v3a5 5 0 0 1 -10 0v-3a6 6 0 0 1 1 -3\" /> <path d=\"M3 13l4 0\" /> <path d=\"M17 13l4 0\" /> <path d=\"M12 20l0 -6\" /> <path d=\"M4 19l3.35 -2\" /> <path d=\"M20 19l-3.35 -2\" /> <path d=\"M4 7l3.75 2.4\" /> <path d=\"M20 7l-3.75 2.4\" />",
  "device-floppy": "<path d=\"M6 4h10l4 4v10a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2\" /> <path d=\"M10 14a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M14 4l0 4l-6 0l0 -4\" />",
  "minus": "<path d=\"M5 12l14 0\" />",
  "square": "<path d=\"M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14\" />",
  "x": "<path d=\"M18 6l-12 12\" /> <path d=\"M6 6l12 12\" />",
  "arrow-back-up": "<path d=\"M9 14l-4 -4l4 -4\" /> <path d=\"M5 10h11a4 4 0 1 1 0 8h-1\" />",
  "arrow-forward-up": "<path d=\"M15 14l4 -4l-4 -4\" /> <path d=\"M19 10h-11a4 4 0 1 0 0 8h1\" />",
  "folder-open": "<path d=\"M5 19l2.757 -7.351a1 1 0 0 1 .936 -.649h12.307a1 1 0 0 1 .986 1.164l-.996 5.211a2 2 0 0 1 -1.964 1.625h-14.026a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v2\" />",
  "folder": "<path d=\"M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2\" />",
  "share-2": "<path d=\"M8 9h-1a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-8a2 2 0 0 0 -2 -2h-1\" /> <path d=\"M12 14v-11\" /> <path d=\"M9 6l3 -3l3 3\" />",
  "check": "<path d=\"M5 12l5 5l10 -10\" />",
  "plus": "<path d=\"M12 5l0 14\" /> <path d=\"M5 12l14 0\" />",
  "chevron-right": "<path d=\"M9 6l6 6l-6 6\" />",
  "chevron-down": "<path d=\"M6 9l6 6l6 -6\" />",
  "trash": "<path d=\"M4 7l16 0\" /> <path d=\"M10 11l0 6\" /> <path d=\"M14 11l0 6\" /> <path d=\"M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12\" /> <path d=\"M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3\" />",
  "eraser": "<path d=\"M19 20h-10.5l-4.21 -4.3a1 1 0 0 1 0 -1.41l10 -10a1 1 0 0 1 1.41 0l5 5a1 1 0 0 1 0 1.41l-9.2 9.3\" /> <path d=\"M18 13.3l-6.3 -6.3\" />",
  "copy": "<path d=\"M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666\" /> <path d=\"M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1\" />",
  "pencil": "<path d=\"M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4\" /> <path d=\"M13.5 6.5l4 4\" />",
  "scissors": "<path d=\"M3 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\" /> <path d=\"M3 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\" /> <path d=\"M8.6 8.6l10.4 10.4\" /> <path d=\"M8.6 15.4l10.4 -10.4\" />",
  "clipboard": "<path d=\"M9 5h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2h-2\" /> <path d=\"M9 5a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2\" />",
  "select-all": "<path d=\"M8 9a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1l0 -6\" /> <path d=\"M12 20v.01\" /> <path d=\"M16 20v.01\" /> <path d=\"M8 20v.01\" /> <path d=\"M4 20v.01\" /> <path d=\"M4 16v.01\" /> <path d=\"M4 12v.01\" /> <path d=\"M4 8v.01\" /> <path d=\"M4 4v.01\" /> <path d=\"M8 4v.01\" /> <path d=\"M12 4v.01\" /> <path d=\"M16 4v.01\" /> <path d=\"M20 4v.01\" /> <path d=\"M20 8v.01\" /> <path d=\"M20 12v.01\" /> <path d=\"M20 16v.01\" /> <path d=\"M20 20v.01\" />",
  "crosshair": "<path d=\"M4 8v-2a2 2 0 0 1 2 -2h2\" /> <path d=\"M4 16v2a2 2 0 0 0 2 2h2\" /> <path d=\"M16 4h2a2 2 0 0 1 2 2v2\" /> <path d=\"M16 20h2a2 2 0 0 0 2 -2v-2\" /> <path d=\"M9 12l6 0\" /> <path d=\"M12 9l0 6\" />",
  "lock": "<path d=\"M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6\" /> <path d=\"M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0\" /> <path d=\"M8 11v-4a4 4 0 1 1 8 0v4\" />",
  "lock-open": "<path d=\"M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -6\" /> <path d=\"M11 16a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M8 11v-5a4 4 0 0 1 8 0\" />",
  "ban": "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\" /> <path d=\"M5.7 5.7l12.6 12.6\" />",
  "folder-plus": "<path d=\"M12 19h-7a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v3.5\" /> <path d=\"M16 19h6\" /> <path d=\"M19 16v6\" />",
  "folder-share": "<path d=\"M13 19h-8a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v4\" /> <path d=\"M16 22l5 -5\" /> <path d=\"M21 21.5v-4.5h-4.5\" />",
  "stack-front": "<path d=\"M12 4l-8 4l8 4l8 -4l-8 -4\" fill=\"currentColor\" /> <path d=\"M8 14l-4 2l8 4l8 -4l-4 -2\" /> <path d=\"M8 10l-4 2l8 4l8 -4l-4 -2\" />",
  "stack-back": "<path d=\"M4 8l8 4l8 -4l-8 -4l-8 4\" /> <path d=\"M12 16l-4 -2l-4 2l8 4l8 -4l-4 -2l-4 2\" fill=\"currentColor\" /> <path d=\"M8 10l-4 2l4 2m8 0l4 -2l-4 -2\" />",
  "photo-plus": "<path d=\"M15 8h.01\" /> <path d=\"M12.5 21h-6.5a3 3 0 0 1 -3 -3v-12a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v6.5\" /> <path d=\"M3 16l5 -5c.928 -.893 2.072 -.893 3 0l4 4\" /> <path d=\"M14 14l1 -1c.67 -.644 1.45 -.824 2.182 -.54\" /> <path d=\"M16 19h6\" /> <path d=\"M19 16v6\" />",
  "upload": "<path d=\"M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2\" /> <path d=\"M7 9l5 -5l5 5\" /> <path d=\"M12 4l0 12\" />",
  "square-plus": "<path d=\"M9 12h6\" /> <path d=\"M12 9v6\" /> <path d=\"M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14\" />",
  "search": "<path d=\"M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\" /> <path d=\"M21 21l-6 -6\" />",
  "refresh": "<path d=\"M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4\" /> <path d=\"M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4\" />",
  "rotate-2": "<path d=\"M15 4.55a8 8 0 0 0 -6 14.9m0 -4.45v5h-5\" /> <path d=\"M18.37 7.16l0 .01\" /> <path d=\"M13 19.94l0 .01\" /> <path d=\"M16.84 18.37l0 .01\" /> <path d=\"M19.37 15.1l0 .01\" /> <path d=\"M19.94 11l0 .01\" />",
  "wall": "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\" /> <path d=\"M4 8h16\" /> <path d=\"M20 12h-16\" /> <path d=\"M4 16h16\" /> <path d=\"M9 4v4\" /> <path d=\"M14 8v4\" /> <path d=\"M8 12v4\" /> <path d=\"M16 12v4\" /> <path d=\"M11 16v4\" />",
  "grid-dots": "<path d=\"M4 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M11 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M18 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M4 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M11 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M18 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" />",
  "grid-4x4": "<path d=\"M3 6h18\" /> <path d=\"M3 12h18\" /> <path d=\"M3 18h18\" /> <path d=\"M6 3v18\" /> <path d=\"M12 3v18\" /> <path d=\"M18 3v18\" />",
  "layout-grid": "<path d=\"M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\" /> <path d=\"M14 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\" /> <path d=\"M4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\" /> <path d=\"M14 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\" />",
  "droplet": "<path d=\"M7.502 19.423c2.602 2.105 6.395 2.105 8.996 0c2.602 -2.105 3.262 -5.708 1.566 -8.546l-4.89 -7.26c-.42 -.625 -1.287 -.803 -1.936 -.397a1.376 1.376 0 0 0 -.41 .397l-4.893 7.26c-1.695 2.838 -1.035 6.441 1.567 8.546\" />",
  "ripple": "<path d=\"M3 7c3 -2 6 -2 9 0s6 2 9 0\" /> <path d=\"M3 17c3 -2 6 -2 9 0s6 2 9 0\" /> <path d=\"M3 12c3 -2 6 -2 9 0s6 2 9 0\" />",
  "brush": "<path d=\"M3 21v-4a4 4 0 1 1 4 4h-4\" /> <path d=\"M21 3a16 16 0 0 0 -12.8 10.2\" /> <path d=\"M21 3a16 16 0 0 1 -10.2 12.8\" /> <path d=\"M10.6 9a9 9 0 0 1 4.4 4.4\" />",
  "bucket-droplet": "<path d=\"M5 16l1.465 1.638a2 2 0 1 1 -3.015 .099l1.55 -1.737\" /> <path d=\"M13.737 9.737c2.299 -2.3 3.23 -5.095 2.081 -6.245c-1.15 -1.15 -3.945 -.217 -6.244 2.082c-2.3 2.299 -3.231 5.095 -2.082 6.244c1.15 1.15 3.946 .218 6.245 -2.081\" /> <path d=\"M7.492 11.818c.362 .362 .768 .676 1.208 .934l6.895 4.047c1.078 .557 2.255 -.075 3.692 -1.512c1.437 -1.437 2.07 -2.614 1.512 -3.692c-.372 -.718 -1.72 -3.017 -4.047 -6.895a6.015 6.015 0 0 0 -.934 -1.208\" />",
  "paint": "<path d=\"M5 5a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -2\" /> <path d=\"M19 6h1a2 2 0 0 1 2 2a5 5 0 0 1 -5 5l-5 0v2\" /> <path d=\"M10 16a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -4\" />",
  "color-picker": "<path d=\"M11 7l6 6\" /> <path d=\"M4 16l11.7 -11.7a1 1 0 0 1 1.4 0l2.6 2.6a1 1 0 0 1 0 1.4l-11.7 11.7h-4v-4\" />",
  "flip-horizontal": "<path d=\"M12 3l0 18\" /> <path d=\"M16 7l0 10l5 0l-5 -10\" /> <path d=\"M8 7l0 10l-5 0l5 -10\" />",
  "zoom-in": "<path d=\"M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\" /> <path d=\"M7 10l6 0\" /> <path d=\"M10 7l0 6\" /> <path d=\"M21 21l-6 -6\" />",
  "zoom-out": "<path d=\"M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\" /> <path d=\"M7 10l6 0\" /> <path d=\"M21 21l-6 -6\" />",
  "focus-centered": "<path d=\"M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M4 8v-2a2 2 0 0 1 2 -2h2\" /> <path d=\"M4 16v2a2 2 0 0 0 2 2h2\" /> <path d=\"M16 4h2a2 2 0 0 1 2 2v2\" /> <path d=\"M16 20h2a2 2 0 0 0 2 -2v-2\" />",
  "shape-2": "<path d=\"M3 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M17 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M17 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M3 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M6.5 17.5l11 -11m-12.5 .5v10m14 -10v10\" />",
  "circle": "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\" />",
  "triangle": "<path d=\"M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0\" />",
  "grid-pattern": "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\" /> <path d=\"M10 8v8\" /> <path d=\"M14 8v8\" /> <path d=\"M8 10h8\" /> <path d=\"M8 14h8\" />",
  "arrow-up": "<path d=\"M12 5l0 14\" /> <path d=\"M18 11l-6 -6\" /> <path d=\"M6 11l6 -6\" />",
  "arrow-down": "<path d=\"M12 5l0 14\" /> <path d=\"M18 13l-6 6\" /> <path d=\"M6 13l6 6\" />",
  "align-left": "<path d=\"M4 6l16 0\" /> <path d=\"M4 12l10 0\" /> <path d=\"M4 18l14 0\" />",
  "package": "<path d=\"M12 3l8 4.5l0 9l-8 4.5l-8 -4.5l0 -9l8 -4.5\" /> <path d=\"M12 12l8 -4.5\" /> <path d=\"M12 12l0 9\" /> <path d=\"M12 12l-8 -4.5\" /> <path d=\"M16 5.25l-8 4.5\" />",
  "video": "<path d=\"M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4\" /> <path d=\"M3 8a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -8\" />",
  "volume": "<path d=\"M15 8a5 5 0 0 1 0 8\" /> <path d=\"M17.7 5a9 9 0 0 1 0 14\" /> <path d=\"M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5\" />",
  "user": "<path d=\"M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0\" /> <path d=\"M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2\" />",
  "photo": "<path d=\"M15 8h.01\" /> <path d=\"M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12\" /> <path d=\"M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5\" /> <path d=\"M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3\" />",
  "library-photo": "<path d=\"M7 5.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666\" /> <path d=\"M4.012 7.26a2.005 2.005 0 0 0 -1.012 1.737v10c0 1.1 .9 2 2 2h10c.75 0 1.158 -.385 1.5 -1\" /> <path d=\"M17 7h.01\" /> <path d=\"M7 13l3.644 -3.644a1.21 1.21 0 0 1 1.712 0l3.644 3.644\" /> <path d=\"M15 12l1.644 -1.644a1.21 1.21 0 0 1 1.712 0l2.644 2.644\" />",
  "bulb": "<path d=\"M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7\" /> <path d=\"M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3\" /> <path d=\"M9.7 17l4.6 0\" />",
  "flag": "<path d=\"M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0v9a5 5 0 0 1 -7 0a5 5 0 0 0 -7 0v-9\" /> <path d=\"M5 21v-7\" />",
  "music": "<path d=\"M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\" /> <path d=\"M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\" /> <path d=\"M9 17v-13h10v13\" /> <path d=\"M9 8h10\" />",
  "file-code": "<path d=\"M14 3v4a1 1 0 0 0 1 1h4\" /> <path d=\"M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2\" /> <path d=\"M10 13l-1 2l1 2\" /> <path d=\"M14 13l1 2l-1 2\" />",
  "click": "<path d=\"M3 12l3 0\" /> <path d=\"M12 3l0 3\" /> <path d=\"M7.8 7.8l-2.2 -2.2\" /> <path d=\"M16.2 7.8l2.2 -2.2\" /> <path d=\"M7.8 16.2l-2.2 2.2\" /> <path d=\"M12 12l9 3l-4 2l-2 4l-3 -9\" />",
  "map": "<path d=\"M3 7l6 -3l6 3l6 -3v13l-6 3l-6 -3l-6 3v-13\" /> <path d=\"M9 4v13\" /> <path d=\"M15 7v13\" />",
  "sign-right": "<path d=\"M8 21h4\" /> <path d=\"M10 21v-10\" /> <path d=\"M10 6v-3\" /> <path d=\"M6 6h10l2 2.5l-2 2.5h-10l0 -5\" />",
  "tornado": "<path d=\"M21 4l-18 0\" /> <path d=\"M13 16l-6 0\" /> <path d=\"M11 20l4 0\" /> <path d=\"M6 8l14 0\" /> <path d=\"M4 12l12 0\" />",
  "flame": "<path d=\"M12 10.941c2.333 -3.308 .167 -7.823 -1 -8.941c0 3.395 -2.235 5.299 -3.667 6.706c-1.43 1.408 -2.333 3.294 -2.333 5.588c0 3.704 3.134 6.706 7 6.706c3.866 0 7 -3.002 7 -6.706c0 -1.712 -1.232 -4.403 -2.333 -5.588c-2.084 3.353 -3.257 3.353 -4.667 2.235\" />",
  "flare": "<path d=\"M12 3l3 6l6 3l-6 3l-3 6l-3 -6l-6 -3l6 -3l3 -6\" />",
  "toggle-right": "<path d=\"M14 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M2 12a6 6 0 0 1 6 -6h8a6 6 0 0 1 6 6a6 6 0 0 1 -6 6h-8a6 6 0 0 1 -6 -6\" />",
  "toggle-left": "<path d=\"M6 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M2 12a6 6 0 0 1 6 -6h8a6 6 0 0 1 6 6a6 6 0 0 1 -6 6h-8a6 6 0 0 1 -6 -6\" />",
  "app-window": "<path d=\"M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10\" /> <path d=\"M6 8h.01\" /> <path d=\"M9 8h.01\" />",
  "backpack": "<path d=\"M5 18v-6a6 6 0 0 1 6 -6h2a6 6 0 0 1 6 6v6a3 3 0 0 1 -3 3h-8a3 3 0 0 1 -3 -3\" /> <path d=\"M10 6v-1a2 2 0 1 1 4 0v1\" /> <path d=\"M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4\" /> <path d=\"M11 10h2\" />",
  "clock": "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\" /> <path d=\"M12 7v5l3 3\" />",
  "bolt": "<path d=\"M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11\" />",
  "stairs": "<path d=\"M22 5h-5v5h-5v5h-5v5h-5\" />",
  "sofa": "<path d=\"M4 11a2 2 0 0 1 2 2v1h12v-1a2 2 0 1 1 4 0v5a1 1 0 0 1 -1 1h-18a1 1 0 0 1 -1 -1v-5a2 2 0 0 1 2 -2\" /> <path d=\"M4 11v-3a3 3 0 0 1 3 -3h10a3 3 0 0 1 3 3v3\" /> <path d=\"M12 5v9\" />",
  "note": "<path d=\"M13 20l7 -7\" /> <path d=\"M13 20v-6a1 1 0 0 1 1 -1h6v-7a2 2 0 0 0 -2 -2h-12a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7\" />",
  "tag": "<path d=\"M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3\" />",
  "filter-off": "<path d=\"M8 4h12v2.172a2 2 0 0 1 -.586 1.414l-3.914 3.914m-.5 3.5v4l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227\" /> <path d=\"M3 3l18 18\" />",
  "alert-circle": "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\" /> <path d=\"M12 8v4\" /> <path d=\"M12 16h.01\" />",
  "alert-triangle": "<path d=\"M12 9v4\" /> <path d=\"M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0\" /> <path d=\"M12 16h.01\" />",
  "info-circle": "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\" /> <path d=\"M12 9h.01\" /> <path d=\"M11 12h1v4h1\" />",
  "link-plus": "<path d=\"M9 15l6 -6\" /> <path d=\"M11 6l.463 -.536a5 5 0 0 1 7.072 0a4.993 4.993 0 0 1 -.001 7.072\" /> <path d=\"M12.603 18.534a5.07 5.07 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463\" /> <path d=\"M16 19h6\" /> <path d=\"M19 16v6\" />",
  "eye": "<path d=\"M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\" /> <path d=\"M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6\" />",
  "history": "<path d=\"M12 8l0 4l2 2\" /> <path d=\"M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5\" />",
  "download": "<path d=\"M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2\" /> <path d=\"M7 11l5 5l5 -5\" /> <path d=\"M12 4l0 12\" />",
  "home": "<path d=\"M5 12l-2 0l9 -9l9 9l-2 0\" /> <path d=\"M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7\" /> <path d=\"M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6\" />",
  "keyboard": "<path d=\"M2 8a2 2 0 0 1 2 -2h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2l0 -8\" /> <path d=\"M6 10l0 .01\" /> <path d=\"M10 10l0 .01\" /> <path d=\"M14 10l0 .01\" /> <path d=\"M18 10l0 .01\" /> <path d=\"M6 14l0 .01\" /> <path d=\"M18 14l0 .01\" /> <path d=\"M10 14l4 .01\" />",
  "mood-smile": "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\" /> <path d=\"M9 10l.01 0\" /> <path d=\"M15 10l.01 0\" /> <path d=\"M9.5 15a3.5 3.5 0 0 0 5 0\" />",
  "device-gamepad-2": "<path d=\"M12 5h3.5a5 5 0 0 1 0 10h-5.5l-4.015 4.227a2.3 2.3 0 0 1 -3.923 -2.035l1.634 -8.173a5 5 0 0 1 4.904 -4.019h3.4\" /> <path d=\"M14 15l4.07 4.284a2.3 2.3 0 0 0 3.925 -2.023l-1.6 -8.232\" /> <path d=\"M8 9v2\" /> <path d=\"M7 10h2\" /> <path d=\"M14 10h2\" />",
  "layout-dashboard": "<path d=\"M5 4h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1\" /> <path d=\"M5 16h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1\" /> <path d=\"M15 12h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1\" /> <path d=\"M15 4h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1\" />",
  "external-link": "<path d=\"M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6\" /> <path d=\"M11 13l9 -9\" /> <path d=\"M15 4h5v5\" />",
  "layers-intersect": "<path d=\"M8 6a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -8\" /> <path d=\"M4 10a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -8\" />",
  "category": "<path d=\"M4 4h6v6h-6l0 -6\" /> <path d=\"M14 4h6v6h-6l0 -6\" /> <path d=\"M4 14h6v6h-6l0 -6\" /> <path d=\"M14 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\" />",
  "folders": "<path d=\"M9 3h3l2 2h5a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2\" /> <path d=\"M17 16v2a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2h2\" />",
  "cloud-upload": "<path d=\"M7 18a4.6 4.4 0 0 1 0 -9a5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7h-1\" /> <path d=\"M9 15l3 -3l3 3\" /> <path d=\"M12 12l0 9\" />",
  "repeat": "<path d=\"M4 12v-3a3 3 0 0 1 3 -3h13m-3 -3l3 3l-3 3\" /> <path d=\"M20 12v3a3 3 0 0 1 -3 3h-13m3 3l-3 -3l3 -3\" />",
  "moon-stars": "<path d=\"M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008\" /> <path d=\"M17 4a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2\" /> <path d=\"M19 11h2m-1 -1v2\" />",
  "contrast": "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\" /> <path d=\"M12 17a5 5 0 0 0 0 -10v10\" />",
  "device-desktop": "<path d=\"M3 5a1 1 0 0 1 1 -1h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10\" /> <path d=\"M7 20h10\" /> <path d=\"M9 16v4\" /> <path d=\"M15 16v4\" />",
  "sparkles": "<path d=\"M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6\" />",
  "layout-align-top": "<path d=\"M4 4l16 0\" /> <path d=\"M9 10a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2l0 -8\" />",
  "walk": "<path d=\"M11 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M7 21l3 -4\" /> <path d=\"M16 21l-2 -4l-3 -3l1 -6\" /> <path d=\"M6 12l2 -3l4 -1l3 3l3 1\" />",
  "circle-dot": "<path d=\"M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\" />",
  "broadcast": "<path d=\"M18.364 19.364a9 9 0 1 0 -12.728 0\" /> <path d=\"M15.536 16.536a5 5 0 1 0 -7.072 0\" /> <path d=\"M11 13a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" />",
  "folder-bolt": "<path d=\"M13 19h-8a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v3.5\" /> <path d=\"M19 16l-2 3h4l-2 3\" />",
  "list-tree": "<path d=\"M9 6h11\" /> <path d=\"M12 12h8\" /> <path d=\"M15 18h5\" /> <path d=\"M5 6v.01\" /> <path d=\"M8 12v.01\" /> <path d=\"M11 18v.01\" />",
  "tool": "<path d=\"M7 10h3v-3l-3.5 -3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1 -3 3l-6 -6a6 6 0 0 1 -8 -8l3.5 3.5\" />",
  "fragile-plank": "<path d=\"M3 9h18v6h-18z\" /> <path d=\"M10 9l1.6 2.4l-1.4 1.6l1.3 2\" /> <path d=\"M6 12h2\" /> <path d=\"M15 12h3\" />",
  "disc": "<path d=\"M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\" /> <path d=\"M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M7 12a5 5 0 0 1 5 -5\" /> <path d=\"M12 17a5 5 0 0 0 5 -5\" />"
};

  const TABLER_FILLED = {
  "player-play": "<path d=\"M6 4v16a1 1 0 0 0 1.524 .852l13 -8a1 1 0 0 0 0 -1.704l-13 -8a1 1 0 0 0 -1.524 .852z\" />",
  "player-pause": "<path d=\"M9 4h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h2a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2z\" /> <path d=\"M17 4h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h2a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2z\" />",
  "player-stop": "<path d=\"M17 4h-10a3 3 0 0 0 -3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3 -3v-10a3 3 0 0 0 -3 -3z\" />",
  "folder": "<path d=\"M9 3a1 1 0 0 1 .608 .206l.1 .087l2.706 2.707h6.586a3 3 0 0 1 2.995 2.824l.005 .176v8a3 3 0 0 1 -2.824 2.995l-.176 .005h-14a3 3 0 0 1 -2.995 -2.824l-.005 -.176v-11a3 3 0 0 1 2.824 -2.995l.176 -.005h4z\" />",
  "flame": "<path d=\"M10 2c0 -.88 1.056 -1.331 1.692 -.722c1.958 1.876 3.096 5.995 1.75 9.12l-.08 .174l.012 .003c.625 .133 1.203 -.43 2.303 -2.173l.14 -.224a1 1 0 0 1 1.582 -.153c1.334 1.435 2.601 4.377 2.601 6.27c0 4.265 -3.591 7.705 -8 7.705s-8 -3.44 -8 -7.706c0 -2.252 1.022 -4.716 2.632 -6.301l.605 -.589c.241 -.236 .434 -.43 .618 -.624c1.43 -1.512 2.145 -2.924 2.145 -4.78\" />",
  "bolt": "<path d=\"M13 2l.018 .001l.016 .001l.083 .005l.011 .002h.011l.038 .009l.052 .008l.016 .006l.011 .001l.029 .011l.052 .014l.019 .009l.015 .004l.028 .014l.04 .017l.021 .012l.022 .01l.023 .015l.031 .017l.034 .024l.018 .011l.013 .012l.024 .017l.038 .034l.022 .017l.008 .01l.014 .012l.036 .041l.026 .027l.006 .009c.12 .147 .196 .322 .218 .513l.001 .012l.002 .041l.004 .064v6h5a1 1 0 0 1 .868 1.497l-.06 .091l-8 11c-.568 .783 -1.808 .38 -1.808 -.588v-6h-5a1 1 0 0 1 -.868 -1.497l.06 -.091l8 -11l.01 -.013l.018 -.024l.033 -.038l.018 -.022l.009 -.008l.013 -.014l.04 -.036l.028 -.026l.008 -.006a1 1 0 0 1 .402 -.199l.011 -.001l.027 -.005l.074 -.013l.011 -.001l.041 -.002z\" />",
  "bulb": "<path d=\"M4 11a1 1 0 0 1 .117 1.993l-.117 .007h-1a1 1 0 0 1 -.117 -1.993l.117 -.007h1z\" /> <path d=\"M12 2a1 1 0 0 1 .993 .883l.007 .117v1a1 1 0 0 1 -1.993 .117l-.007 -.117v-1a1 1 0 0 1 1 -1z\" /> <path d=\"M21 11a1 1 0 0 1 .117 1.993l-.117 .007h-1a1 1 0 0 1 -.117 -1.993l.117 -.007h1z\" /> <path d=\"M4.893 4.893a1 1 0 0 1 1.32 -.083l.094 .083l.7 .7a1 1 0 0 1 -1.32 1.497l-.094 -.083l-.7 -.7a1 1 0 0 1 0 -1.414z\" /> <path d=\"M17.693 4.893a1 1 0 0 1 1.497 1.32l-.083 .094l-.7 .7a1 1 0 0 1 -1.497 -1.32l.083 -.094l.7 -.7z\" /> <path d=\"M14 18a1 1 0 0 1 1 1a3 3 0 0 1 -6 0a1 1 0 0 1 .883 -.993l.117 -.007h4z\" /> <path d=\"M12 6a6 6 0 0 1 3.6 10.8a1 1 0 0 1 -.471 .192l-.129 .008h-6a1 1 0 0 1 -.6 -.2a6 6 0 0 1 3.6 -10.8z\" />",
  "flag": "<path d=\"M4 5a1 1 0 0 1 .3 -.714a6 6 0 0 1 8.213 -.176l.351 .328a4 4 0 0 0 5.272 0l.249 -.227c.61 -.483 1.527 -.097 1.61 .676l.005 .113v9a1 1 0 0 1 -.3 .714a6 6 0 0 1 -8.213 .176l-.351 -.328a4 4 0 0 0 -5.136 -.114v6.552a1 1 0 0 1 -1.993 .117l-.007 -.117v-16z\" />",
  "circle-dot": "<path d=\"M17 3.34a10 10 0 1 1 -14.995 8.984l-.005 -.324l.005 -.324a10 10 0 0 1 14.995 -8.336zm-5 6.66a2 2 0 0 0 -1.977 1.697l-.018 .154l-.005 .149l.005 .15a2 2 0 1 0 1.995 -2.15z\" />",
  "map-pin": "<path d=\"M18.364 4.636a9 9 0 0 1 .203 12.519l-.203 .21l-4.243 4.242a3 3 0 0 1 -4.097 .135l-.144 -.135l-4.244 -4.243a9 9 0 0 1 12.728 -12.728zm-6.364 3.364a3 3 0 1 0 0 6a3 3 0 0 0 0 -6\" />",
  "sun": "<path d=\"M12 19a1 1 0 0 1 .993 .883l.007 .117v1a1 1 0 0 1 -1.993 .117l-.007 -.117v-1a1 1 0 0 1 1 -1z\" /> <path d=\"M18.313 16.91l.094 .083l.7 .7a1 1 0 0 1 -1.32 1.497l-.094 -.083l-.7 -.7a1 1 0 0 1 1.218 -1.567l.102 .07z\" /> <path d=\"M7.007 16.993a1 1 0 0 1 .083 1.32l-.083 .094l-.7 .7a1 1 0 0 1 -1.497 -1.32l.083 -.094l.7 -.7a1 1 0 0 1 1.414 0z\" /> <path d=\"M4 11a1 1 0 0 1 .117 1.993l-.117 .007h-1a1 1 0 0 1 -.117 -1.993l.117 -.007h1z\" /> <path d=\"M21 11a1 1 0 0 1 .117 1.993l-.117 .007h-1a1 1 0 0 1 -.117 -1.993l.117 -.007h1z\" /> <path d=\"M6.213 4.81l.094 .083l.7 .7a1 1 0 0 1 -1.32 1.497l-.094 -.083l-.7 -.7a1 1 0 0 1 1.217 -1.567l.102 .07z\" /> <path d=\"M19.107 4.893a1 1 0 0 1 .083 1.32l-.083 .094l-.7 .7a1 1 0 0 1 -1.497 -1.32l.083 -.094l.7 -.7a1 1 0 0 1 1.414 0z\" /> <path d=\"M12 2a1 1 0 0 1 .993 .883l.007 .117v1a1 1 0 0 1 -1.993 .117l-.007 -.117v-1a1 1 0 0 1 1 -1z\" /> <path d=\"M12 7a5 5 0 1 1 -4.995 5.217l-.005 -.217l.005 -.217a5 5 0 0 1 4.995 -4.783z\" />",
  "moon": "<path d=\"M12 1.992a10 10 0 1 0 9.236 13.838c.341 -.82 -.476 -1.644 -1.298 -1.31a6.5 6.5 0 0 1 -6.864 -10.787l.077 -.08c.551 -.63 .113 -1.653 -.758 -1.653h-.266l-.068 -.006l-.06 -.002z\" />",
  "square": "<path d=\"M19 2h-14a3 3 0 0 0 -3 3v14a3 3 0 0 0 3 3h14a3 3 0 0 0 3 -3v-14a3 3 0 0 0 -3 -3z\" />",
  "circle": "<path d=\"M7 3.34a10 10 0 1 1 -4.995 8.984l-.005 -.324l.005 -.324a10 10 0 0 1 4.995 -8.336z\" />",
  "triangle": "<path d=\"M12 1.67a2.914 2.914 0 0 0 -2.492 1.403l-8.11 13.537a2.914 2.914 0 0 0 2.484 4.385h16.225a2.914 2.914 0 0 0 2.503 -4.371l-8.116 -13.546a2.917 2.917 0 0 0 -2.494 -1.408z\" />",
  "star": "<path d=\"M8.243 7.34l-6.38 .925l-.113 .023a1 1 0 0 0 -.44 1.684l4.622 4.499l-1.09 6.355l-.013 .11a1 1 0 0 0 1.464 .944l5.706 -3l5.693 3l.1 .046a1 1 0 0 0 1.352 -1.1l-1.091 -6.355l4.624 -4.5l.078 -.085a1 1 0 0 0 -.633 -1.62l-6.38 -.926l-2.852 -5.78a1 1 0 0 0 -1.794 0l-2.853 5.78z\" />",
  "trophy": "<path d=\"M17 3a1 1 0 0 1 .993 .883l.007 .117v2h3a1 1 0 0 1 1 1v2a4 4 0 0 1 -3.027 3.882l-.178 .04a5.012 5.012 0 0 1 -3.795 3.829v2.249h2a1 1 0 0 1 0 2h-10a1 1 0 0 1 0 -2h2v-2.249a5.012 5.012 0 0 1 -3.795 -3.829l-.178 -.04a4 4 0 0 1 -3.027 -3.882v-2a1 1 0 0 1 1 -1h3v-2a1 1 0 0 1 1 -1h10zm-12 5h-2v1a2 2 0 0 0 1.637 1.965l.363 .035v-3zm14 0h-2v3a2 2 0 0 0 2 -2v-1z\" />",
  "medal": "<path d=\"M12 2l2.121 1.414l2.546 .122l1.242 2.226l2.091 1.456l-.122 2.546l1.122 2.236l-1.122 2.236l.122 2.546l-2.091 1.456l-1.242 2.226l-2.546 .122l-2.121 1.414l-2.121 -1.414l-2.546 -.122l-1.242 -2.226l-2.091 -1.456l.122 -2.546l-1.122 -2.236l1.122 -2.236l-.122 -2.546l2.091 -1.456l1.242 -2.226l2.546 -.122l2.121 -1.414zm0 6a4 4 0 1 0 0 8a4 4 0 0 0 0 -8zm0 2a2 2 0 1 1 0 4a2 2 0 0 1 0 -4z\" />",
  "lock": "<path d=\"M12 2a5 5 0 0 1 5 5v3a3 3 0 0 1 3 3v6a3 3 0 0 1 -3 3h-10a3 3 0 0 1 -3 -3v-6a3 3 0 0 1 3 -3v-3a5 5 0 0 1 5 -5m0 12a2 2 0 0 0 -1.995 1.85l-.005 .15a2 2 0 1 0 2 -2m0 -10a3 3 0 0 0 -3 3v3h6v-3a3 3 0 0 0 -3 -3\" />",
  "sparkles": "<path d=\"M16 19a1 1 0 0 1 0 -2a1 1 0 0 0 1 -1c0 -1.333 2 -1.333 2 0a1 1 0 0 0 1 1c1.333 0 1.333 2 0 2a1 1 0 0 0 -1 1c0 1.333 -2 1.333 -2 0a1 1 0 0 0 -1 -1\" /> <path d=\"M3 11a5 5 0 0 0 5 -5c0 -1.333 2 -1.333 2 0a5 5 0 0 0 5 5c1.333 0 1.333 2 0 2a5 5 0 0 0 -5 5a1 1 0 0 1 -2 0a5 5 0 0 0 -5 -5c-1.333 0 -1.333 -2 0 -2\" /> <path d=\"M16 7a1 1 0 0 1 0 -2a1 1 0 0 0 1 -1c0 -1.333 2 -1.333 2 0a1 1 0 0 0 1 1c1.333 0 1.333 2 0 2a1 1 0 0 0 -1 1c0 1.333 -2 1.333 -2 0a1 1 0 0 0 -1 -1\" />",
  "pointer": "<path d=\"M3.039 4.277l3.904 13.563c.185 .837 .92 1.516 1.831 1.642l.17 .016a2.2 2.2 0 0 0 1.982 -1.006l.045 -.078l1.4 -2.072l4.05 4.05a2.067 2.067 0 0 0 2.924 0l1.047 -1.047c.388 -.388 .606 -.913 .606 -1.461l-.008 -.182a2.067 2.067 0 0 0 -.598 -1.28l-4.047 -4.048l2.103 -1.412c.726 -.385 1.18 -1.278 1.053 -2.189a2.2 2.2 0 0 0 -1.701 -1.845l-13.524 -3.89a1 1 0 0 0 -1.236 1.24z\" />",
  "disc": "<path d=\"M12 2a10 10 0 1 0 10 10a10 10 0 0 0 -10 -10zm0 13a3 3 0 1 1 3 -3a3 3 0 0 1 -3 3zm0 -4a1 1 0 1 0 1 1a1 1 0 0 0 -1 -1z\" />"
};

  // Map legacy glyph identifiers & short aliases directly to Tabler icon keys
  const GLYPH_TO_TABLER = {
    arrow_selector_tool: "pointer",
    near_me: "pointer",
    open_with: "arrows-move",
    open_in_full: "arrows-maximize",
    rotate_right: "rotate-clockwise",
    join: "layout-collage",
    construction: "hammer",
    palette: "palette",
    play_arrow: "player-play",
    pause: "player-pause",
    stop: "player-stop",
    pin_drop: "map-pin",
    public: "world",
    fullscreen: "maximize",
    light_mode: "sun",
    dark_mode: "moon",
    account_tree: "hierarchy-2",
    tune: "adjustments-horizontal",
    terminal: "terminal-2",
    bug_report: "bug",
    save: "device-floppy",
    remove: "minus",
    crop_square: "square",
    close: "x",
    undo: "arrow-back-up",
    redo: "arrow-forward-up",
    folder_open: "folder-open",
    folder: "folder",
    ios_share: "share-2",
    check: "check",
    add: "plus",
    chevron_right: "chevron-right",
    expand_more: "chevron-down",
    delete: "trash",
    delete_sweep: "eraser",
    content_copy: "copy",
    file_copy: "copy",
    drive_file_rename_outline: "pencil",
    edit: "pencil",
    content_cut: "scissors",
    content_paste: "clipboard",
    select_all: "select-all",
    my_location: "crosshair",
    lock: "lock",
    lock_open: "lock-open",
    block: "ban",
    create_new_folder: "folder-plus",
    drive_file_move: "folder-share",
    flip_to_front: "stack-front",
    flip_to_back: "stack-back",
    add_photo_alternate: "photo-plus",
    upload_file: "upload",
    add_box: "square-plus",
    search: "search",
    refresh: "refresh",
    restart_alt: "rotate-2",
    fence: "wall",
    grid_on: "grid-dots",
    grid_4x4: "grid-4x4",
    grid_view: "layout-grid",
    ink_eraser: "eraser",
    water: "droplet",
    waves: "ripple",
    brush: "brush",
    format_color_fill: "bucket-droplet",
    format_paint: "paint",
    colorize: "color-picker",
    flip: "flip-horizontal",
    zoom_in: "zoom-in",
    zoom_out: "zoom-out",
    fit_screen: "focus-centered",
    shapes: "shape-2",
    circle: "circle",
    rectangle: "square",
    change_history: "triangle",
    pattern: "grid-pattern",
    arrow_upward: "arrow-up",
    arrow_downward: "arrow-down",
    format_align_left: "align-left",
    inventory_2: "package",
    videocam: "video",
    volume_up: "volume",
    person: "user",
    image: "photo",
    imagesmode: "photo",
    photo_library: "library-photo",
    lightbulb: "bulb",
    flag: "flag",
    music_note: "music",
    description: "file-code",
    touch_app: "click",
    map: "map",
    signpost: "sign-right",
    cyclone: "tornado",
    explosion: "flare",
    local_fire_department: "flame",
    toggle_on: "toggle-right",
    toggle_off: "toggle-left",
    web_asset: "app-window",
    backpack: "backpack",
    flashlight_on: "bulb",
    timer: "clock",
    bolt: "bolt",
    stairs: "stairs",
    weekend: "sofa",
    sticky_note_2: "note",
    sell: "tag",
    filter_alt_off: "filter-off",
    error: "alert-circle",
    warning: "alert-triangle",
    info: "info-circle",
    add_link: "link-plus",
    visibility: "eye",
    restore: "history",
    download: "download",
    home: "home",
    keyboard: "keyboard",
    face: "mood-smile",
    sports_esports: "device-gamepad-2",
    history: "history",
    dashboard_customize: "layout-dashboard",
    open_in_new: "external-link",
    layers: "layers-intersect",
    category: "category",
    perm_media: "folders",
    cloud_sync: "cloud-upload",
    repeat: "repeat",
    bedtime: "moon-stars",
    contrast: "contrast",
    desktop_windows: "device-desktop",
    auto_awesome: "sparkles",
    vertical_align_top: "layout-align-top",
    accessibility_new: "walk",
    radio_button_checked: "circle-dot",
    radio_button_unchecked: "circle",
    sensors: "broadcast",
    folder_bolt: "folder-bolt",
    list_tree: "list-tree",
    tool: "tool",
    fragile_plank: "fragile-plank"
  };

  // Semantic engine object & action icon registry
  const Icon = {
    select: { g: "pointer" }, move: { g: "arrows-move" }, resize: { g: "arrows-maximize" }, rotate: { g: "rotate-clockwise" },
    undo: { g: "arrow-back-up" }, redo: { g: "arrow-forward-up" }, save: { g: "device-floppy" }, load: { g: "folder-open" }, export: { g: "share-2" },
    play: { g: "player-play", f: true }, stop: { g: "player-stop", f: true }, pause: { g: "player-pause", f: true },
    lit: { g: "sun" }, unlit: { g: "moon" }, build: { g: "hammer" },
    check: { g: "check" }, close: { g: "x" }, add: { g: "plus" }, chevron: { g: "chevron-right" },
    trash: { g: "trash", c: "#f87171" }, duplicate: { g: "copy" }, rename: { g: "pencil" },
    cut: { g: "scissors" }, copy: { g: "copy" }, paste: { g: "clipboard" }, selectAll: { g: "select-all" },
    focus: { g: "crosshair" }, lock: { g: "lock" }, unlock: { g: "lock-open" }, solid: { g: "ban" },
    group: { g: "folder-plus", c: "#facc15" }, ungroup: { g: "folder-share" },
    front: { g: "stack-front" }, back: { g: "stack-back" }, edit: { g: "pencil" },
    newFolder: { g: "folder-plus", c: "#facc15" }, newSprite: { g: "photo-plus", c: "#fb923c" },
    importAudio: { g: "upload", c: "#2dd4bf" }, playSmall: { g: "player-play" }, stopSmall: { g: "player-stop" }, insert: { g: "square-plus" },
    wall: { g: "wall", c: "#cbd5e1" }, floor: { g: "grid-dots", c: "#d6a066" }, erase: { g: "eraser", c: "#f87171" },
    water: { g: "ripple", c: "#38bdf8" },
    brush: { g: "brush", c: "#60a5fa" }, merge: { g: "layout-collage", c: "#a855f7" },
    pen: { g: "pencil" }, eraser: { g: "eraser" }, bucket: { g: "bucket-droplet" }, eyedropper: { g: "color-picker" },
    mirrorX: { g: "flip-horizontal" }, zoomIn: { g: "zoom-in" }, zoomOut: { g: "zoom-out" }, fitScreen: { g: "focus-centered" },
    workspace: { g: "world", c: "#4ade80" }, storage: { g: "package", c: "#f59e0b" },
    visual: { g: "palette", c: "#c084fc" }, camera: { g: "video", c: "#60a5fa" }, audio: { g: "volume", c: "#2dd4bf" },
    player: { g: "user", c: "#38bdf8" },
    folder: { g: "folder", c: "#facc15", f: true }, folderOpen: { g: "folder-open", c: "#facc15" },
    sprite: { g: "photo", c: "#fb923c" }, object: { g: "photo", c: "#fb923c" },
    structure: { g: "layout-grid", c: "#94a3b8" }, light: { g: "bulb", c: "#fde047" },
    spawn: { g: "flag", c: "#4ade80" }, music: { g: "music", c: "#2dd4bf" },
    script: { g: "file-code", c: "#38bdf8" },
    prompt: { g: "click", c: "#eab308" },
    terminal: { g: "terminal-2", c: "#a855f7" },
    level: { g: "map", c: "#eab308" },
    sign: { g: "sign-right", c: "#d97706" },
    teleport: { g: "tornado", c: "#06b6d4" },
    teleportTrigger: { g: "tornado", c: "#06b6d4" },
    teleportPointA: { g: "crosshair", c: "#38bdf8" },
    teleportPointB: { g: "map-pin", c: "#f59e0b" },
    explosion: { g: "flare", c: "#fb923c" },
    fire: { g: "flame", c: "#f97316", f: true },
    notes: { g: "music", c: "#a78bfa" },
    cameraTrigger: { g: "video", c: "#38bdf8" },
    tweakGroup: { g: "adjustments-horizontal", c: "#a855f7" },
    tweakActive: { g: "toggle-right", c: "#4ade80" },
    tweakInactive: { g: "toggle-left", c: "#94a3b8" },
    window: { g: "app-window", c: "#60a5fa" },
    engineWindow: { g: "app-window", c: "#c084fc" },
    engineui: { g: "app-window", c: "#c084fc" },
    image: { g: "photo", c: "#f472b6" }, images: { g: "library-photo", c: "#f472b6" },
    item: { g: "backpack", c: "#fbbf24" }, items: { g: "backpack", c: "#fbbf24" },
    flashlight: { g: "bulb", c: "#fde047" },
    minigame: { g: "clock", c: "#38bdf8" },
    events: { g: "bolt", c: "#f59e0b" },
    achievements: { g: "trophy", c: "#f59e0b" },
    achievement: { g: "medal", c: "#38bdf8" },
    ladder: { g: "stairs", c: "#eab308" },
    sofa: { g: "sofa", c: "#60a5fa" },
    devText: { g: "note", c: "#94a3b8" },
    textBlock: { g: "note", c: "#f1f5f9" },
    texture: { g: "grid-pattern", c: "#38bdf8" },
    spatialAudio: { g: "broadcast", c: "#38bdf8" },
    tool: { g: "tool" },
    fragilePlank: { g: "fragile-plank", c: "#d97706" },
    soundtracks: { g: "disc", c: "#a855f7", f: true },
    soundtrack: { g: "music", c: "#c084fc" }
  };

  function resolveTablerName(rawName) {
    if (!rawName) return "square";
    const s = String(rawName).trim();
    if (Icon[s]) return Icon[s].g;
    if (TABLER_OUTLINE[s]) return s;
    if (GLYPH_TO_TABLER[s]) return GLYPH_TO_TABLER[s];
    return "square";
  }

  function buildTablerSvg(tablerName, wantFilled) {
    const useFill = wantFilled && TABLER_FILLED[tablerName];
    const body = useFill ? TABLER_FILLED[tablerName] : (TABLER_OUTLINE[tablerName] || TABLER_OUTLINE["square"]);
    if (useFill) {
      return `<svg class="ti-svg ti-is-filled" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;
    }
    return `<svg class="ti-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function renderIntoMi(el, rawName, forceFilled) {
    if (!el) return;
    if (!el.dataset.tiRaw && rawName && rawName !== el.dataset.tiName) {
      el.dataset.tiRaw = rawName;
    }
    const def = Icon[rawName];
    const tName = resolveTablerName(rawName);
    const shouldFill = Boolean(
      forceFilled ||
      (def && def.f) ||
      el.classList.contains("fill") ||
      el.classList.contains("play-tri-icon") ||
      el.classList.contains("stop-sq-icon") ||
      rawName === "radio_button_checked" ||
      el.dataset.tiRaw === "radio_button_checked"
    );
    el.dataset.tiName = tName;
    el.dataset.tiFill = shouldFill ? "1" : "0";
    el.innerHTML = buildTablerSvg(tName, shouldFill);
  }

  function iconEl(name, cls, colored) {
    const def = Icon[name] || { g: name };
    const s = document.createElement("span");
    s.className = "mi" + (colored ? " fill" : "") + (cls ? " " + cls : "");
    if (colored && def.c) s.style.color = def.c;
    renderIntoMi(s, name, Boolean(colored && def.f));
    return s;
  }

  function hydrateIcons(root) {
    const scope = root || document;
    if (!scope || !scope.querySelectorAll) return;

    scope.querySelectorAll("[data-icon]").forEach((el) => {
      if (el.querySelector(":scope > .mi")) return;
      el.prepend(iconEl(el.dataset.icon, "", el.hasAttribute("data-colored")));
    });

    scope.querySelectorAll("span.mi").forEach((el) => {
      if (el.querySelector(":scope > svg.ti-svg")) return;
      const raw = (el.textContent || "").trim();
      if (!raw) return;
      renderIntoMi(el, raw, el.classList.contains("fill"));
    });
  }

  let _mo = null;
  function startIconObserver() {
    if (_mo || typeof MutationObserver === "undefined" || typeof document === "undefined") return;
    let pending = false;
    const flush = () => {
      pending = false;
      hydrateIcons(document);
    };
    _mo = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === "childList") {
          const tgt = m.target;
          if (tgt && tgt.nodeType === 1 && tgt.classList && tgt.classList.contains("mi")) {
            if (!tgt.querySelector(":scope > svg.ti-svg")) {
              const raw = (tgt.textContent || "").trim();
              if (raw) renderIntoMi(tgt, raw, tgt.classList.contains("fill"));
            }
            continue;
          }
          for (let j = 0; j < m.addedNodes.length; j++) {
            const n = m.addedNodes[j];
            if (n.nodeType === 1) {
              if (n.classList && n.classList.contains("mi")) {
                if (!n.querySelector(":scope > svg.ti-svg")) {
                  const raw = (n.textContent || "").trim();
                  if (raw) renderIntoMi(n, raw, n.classList.contains("fill"));
                }
              } else if (n.querySelector && (n.querySelector("span.mi") || n.querySelector("[data-icon]"))) {
                hydrateIcons(n);
              }
            } else if (n.nodeType === 3 && tgt && tgt.nodeType === 1 && tgt.classList && tgt.classList.contains("mi")) {
              const raw = (tgt.textContent || "").trim();
              if (raw && !tgt.querySelector(":scope > svg.ti-svg")) {
                renderIntoMi(tgt, raw, tgt.classList.contains("fill"));
              }
            }
          }
        } else if (m.type === "attributes" && m.target && m.target.classList && m.target.classList.contains("mi")) {
          const el = m.target;
          if (el.dataset.tiName) {
            const rawKey = el.dataset.tiRaw || el.dataset.tiName;
            const def = Icon[rawKey];
            const wantFill = Boolean(
              (def && def.f) ||
              el.classList.contains("fill") ||
              el.classList.contains("play-tri-icon") ||
              el.classList.contains("stop-sq-icon") ||
              rawKey === "radio_button_checked"
            );
            if ((wantFill ? "1" : "0") !== el.dataset.tiFill && TABLER_FILLED[el.dataset.tiName]) {
              renderIntoMi(el, rawKey, wantFill);
            }
          }
        }
      }
      if (!pending && document.querySelector && document.querySelector("span.mi:not([data-ti-name])")) {
        pending = true;
        queueMicrotask(flush);
      }
    });
    const rootNode = document.body || document.documentElement;
    if (rootNode) {
      _mo.observe(rootNode, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    }
  }

  global.Icon = Icon;
  global.iconEl = iconEl;
  global.hydrateIcons = hydrateIcons;
  global.TablerIcons = {
    outline: TABLER_OUTLINE,
    filled: TABLER_FILLED,
    resolve: resolveTablerName,
    renderInto: renderIntoMi,
    svg: buildTablerSvg
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        hydrateIcons(document);
        startIconObserver();
      });
    } else {
      hydrateIcons(document);
      startIconObserver();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
