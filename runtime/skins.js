// ============================================================
// СКИНЫ. Персонаж рисуется в (0,0), "лицо" смотрит в +X.
// ============================================================
const SKINS = [
  { id: 'duck',     name: 'DUCK',      type: 'duck' },
  { id: 'cat',      name: 'CAT',       type: 'cat' },
  { id: 'frog',     name: 'FROG',      type: 'frog' },
  { id: 'gordon',   name: 'GORDON',    type: 'gordon' },
  { id: 'ghost',    name: 'GHOST',     type: 'ghost' },
  { id: 'pacman',   name: 'PAC-MAN',   type: 'pacman' },
  { id: 'fridge',   name: 'FRIDGE',    type: 'fridge' },
  { id: 'canister', name: 'CANISTER',  type: 'canister' },
  { id: 'stool',    name: 'STOOL',     type: 'stool' },
  { id: 'astro',    name: 'ASTRONAUT', type: 'astro' }
];

const SKIN_DRAWERS = {
  duck(c) {
    c.fillStyle = '#facc15';
    c.beginPath();
    c.arc(0, 0, 8.5, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#eab308';
    c.fillRect(-4, -10, 8, 3);
    c.fillRect(-4, 7, 8, 3);

    c.fillStyle = '#f97316';
    c.fillRect(4, -3, 6, 6);

    c.fillStyle = '#111827';
    c.fillRect(2, -4, 2, 2);
    c.fillRect(2, 2, 2, 2);
  },

  cat(c) {
    c.fillStyle = '#1e293b';
    c.beginPath();
    c.arc(0, 0, 8, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#0f172a';
    c.beginPath();
    c.moveTo(-2, -8); c.lineTo(2, -11); c.lineTo(3, -6); c.fill();
    c.beginPath();
    c.moveTo(-2, 8); c.lineTo(2, 11); c.lineTo(3, 6); c.fill();

    c.fillStyle = '#22c55e';
    c.fillRect(3, -3, 2, 2);
    c.fillRect(3, 1, 2, 2);
    c.fillStyle = '#fb7185';
    c.fillRect(5, -1, 2, 2);
  },

  frog(c) {
    c.fillStyle = '#4ade80';
    c.beginPath();
    c.ellipse(0, 0, 8, 7.5, 0, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#16a34a';
    c.beginPath();
    c.arc(2, -6, 3, 0, Math.PI * 2);
    c.arc(2, 6, 3, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#000000';
    c.fillRect(2, -7, 2, 2);
    c.fillRect(2, 5, 2, 2);
  },

  gordon(c) {
    // HEV-костюм
    c.fillStyle = '#ea580c';
    c.fillRect(-6, -11, 12, 22);
    c.fillStyle = '#1c1917';
    c.fillRect(-6, -11, 3, 22);
    // Руки
    c.fillStyle = '#c2410c';
    c.fillRect(-2, -12, 8, 3);
    c.fillRect(-2, 9, 8, 3);
    // Голова
    c.fillStyle = '#f3cba0';
    c.beginPath();
    c.arc(1, 0, 6, 0, Math.PI * 2);
    c.fill();
    // Волосы
    c.fillStyle = '#3f2a14';
    c.beginPath();
    c.arc(-1, 0, 5.5, Math.PI * 0.5, Math.PI * 1.5);
    c.fill();
    // Борода
    c.fillRect(4, -3, 3, 6);
    // Очки
    c.fillStyle = '#e2e8f0';
    c.fillRect(3, -4, 2, 3);
    c.fillRect(3, 1, 2, 3);
    c.fillStyle = '#0f172a';
    c.fillRect(3.5, -3.5, 1, 2);
    c.fillRect(3.5, 1.5, 1, 2);
  },

  ghost(c) {
    c.fillStyle = '#e0f2fe';
    c.beginPath();
    c.arc(1, 0, 8, -Math.PI / 2, Math.PI / 2);
    c.lineTo(-8, 8);
    c.lineTo(-5, 5);
    c.lineTo(-8, 2);
    c.lineTo(-5, -1);
    c.lineTo(-8, -4);
    c.lineTo(-5, -6);
    c.lineTo(-8, -8);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(125, 211, 252, 0.6)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = '#0f172a';
    c.fillRect(3, -5, 3, 3);
    c.fillRect(3, 2, 3, 3);
    c.fillRect(6, -1, 2, 2);
  },

  pacman(c) {
    c.fillStyle = '#facc15';
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 9, 0.6, Math.PI * 2 - 0.6);
    c.closePath();
    c.fill();
    c.fillStyle = '#111827';
    c.beginPath();
    c.arc(1, -4.5, 1.4, 0, Math.PI * 2);
    c.fill();
  },

  fridge(c) {
    // Вид сверху: белый прямоугольник-корпус, дверца спереди (+X) с серыми ручками
    c.fillStyle = '#f1f5f9';
    c.fillRect(-9, -9, 18, 18);
    // Тень/грань задней стенки
    c.fillStyle = '#cbd5e1';
    c.fillRect(-9, -9, 4, 18);
    // Линия дверцы
    c.fillStyle = '#94a3b8';
    c.fillRect(3, -9, 1, 18);
    // Серые ручки (верхняя и нижняя дверца)
    c.fillStyle = '#6b7280';
    c.fillRect(5, -6, 2, 5);
    c.fillRect(5, 1, 2, 5);
    // Контур
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 1;
    c.strokeRect(-9, -9, 18, 18);
  },

  canister(c) {
    // Красная канистра: белая ручка сверху, белый носик спереди (+X)
    c.fillStyle = '#dc2626';
    c.fillRect(-8, -9, 16, 18);
    // Тёмная кромка
    c.fillStyle = '#991b1b';
    c.fillRect(-8, -9, 3, 18);
    // Ребро жёсткости
    c.strokeStyle = '#991b1b';
    c.lineWidth = 1;
    c.strokeRect(-5, -6, 10, 12);
    // Белая ручка (по центру)
    c.fillStyle = '#ffffff';
    c.fillRect(-4, -2, 7, 4);
    c.fillStyle = '#dc2626';
    c.fillRect(-3, -1, 5, 2);
    // Белый носик (вперёд)
    c.fillStyle = '#ffffff';
    c.fillRect(8, -2, 4, 4);
    c.fillRect(6, -3, 2, 6);
  },

  stool(c) {
    // Светлая табуретка: круглое сиденье + 4 ножки по углам
    c.fillStyle = '#c9a877';
    c.fillRect(-9, -9, 3, 3);
    c.fillRect(6, -9, 3, 3);
    c.fillRect(-9, 6, 3, 3);
    c.fillRect(6, 6, 3, 3);
    // Сиденье
    c.fillStyle = '#f5e6c8';
    c.beginPath();
    c.arc(0, 0, 8, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#d6bd8f';
    c.lineWidth = 1;
    c.stroke();
    // Волокна дерева
    c.strokeStyle = '#e2cfa3';
    c.beginPath();
    c.moveTo(-5, -3); c.lineTo(5, -3);
    c.moveTo(-6, 0);  c.lineTo(6, 0);
    c.moveTo(-5, 3);  c.lineTo(5, 3);
    c.stroke();
    // Метка направления (чтобы было видно, куда "смотрит")
    c.fillStyle = '#d6bd8f';
    c.fillRect(5, -1, 3, 2);
  },

  astro(c) {
    // Рюкзак (сзади)
    c.fillStyle = '#94a3b8';
    c.fillRect(-10, -6, 5, 12);
    // Скафандр
    c.fillStyle = '#f8fafc';
    c.fillRect(-6, -10, 12, 20);
    // Руки
    c.fillStyle = '#e2e8f0';
    c.fillRect(-2, -12, 8, 3);
    c.fillRect(-2, 9, 8, 3);
    // Оранжевые полосы
    c.fillStyle = '#f97316';
    c.fillRect(-6, -10, 12, 2);
    c.fillRect(-6, 8, 12, 2);
    // Шлем
    c.fillStyle = '#f1f5f9';
    c.beginPath();
    c.arc(2, 0, 7, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 1;
    c.stroke();
    // Стекло
    c.fillStyle = '#0ea5e9';
    c.beginPath();
    c.ellipse(4, 0, 3.5, 5, 0, 0, Math.PI * 2);
    c.fill();
    // Блик
    c.fillStyle = 'rgba(255, 255, 255, 0.7)';
    c.fillRect(4, -3, 1.5, 2);
  }
};

const SKIN_DRAWERS_SIDE = {
  duck(c) {
    // Лапки
    c.fillStyle = '#ea580c';
    c.fillRect(-3, 7, 2.5, 3);
    c.fillRect(2, 7, 2.5, 3);
    c.fillRect(-3, 9.2, 4, 1.8);
    c.fillRect(2, 9.2, 4, 1.8);
    // Тело и хвост
    c.fillStyle = '#facc15';
    c.beginPath();
    c.ellipse(-1, 2.5, 7.5, 5.5, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(-6, 1); c.lineTo(-10.5, -2.5); c.lineTo(-7.5, 4); c.closePath();
    c.fill();
    // Голова
    c.beginPath();
    c.arc(2.5, -4, 5, 0, Math.PI * 2);
    c.fill();
    // Крыло
    c.fillStyle = '#eab308';
    c.beginPath();
    c.ellipse(-1.5, 3, 4.5, 2.6, -0.15, 0, Math.PI * 2);
    c.fill();
    // Клюв (+X)
    c.fillStyle = '#f97316';
    c.fillRect(6.5, -5, 5, 3);
    // Глаз
    c.fillStyle = '#111827';
    c.fillRect(3.5, -6, 2, 2);
  },

  cat(c) {
    // Хвост (-X)
    c.strokeStyle = '#1e293b';
    c.lineWidth = 2.6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-5, 5);
    c.quadraticCurveTo(-11, 2, -9, -5);
    c.stroke();
    // Лапы
    c.fillStyle = '#0f172a';
    c.fillRect(-5, 6, 3, 5);
    c.fillRect(2, 6, 3, 5);
    // Тело
    c.fillStyle = '#1e293b';
    c.beginPath();
    c.ellipse(-1, 2.5, 6.5, 5.5, 0, 0, Math.PI * 2);
    c.fill();
    // Голова
    c.beginPath();
    c.arc(3, -4, 5, 0, Math.PI * 2);
    c.fill();
    // Ухо
    c.fillStyle = '#0f172a';
    c.beginPath();
    c.moveTo(0, -7); c.lineTo(2.5, -11.5); c.lineTo(5, -7); c.fill();
    // Глаз и нос
    c.fillStyle = '#22c55e';
    c.fillRect(4.5, -5.5, 2.2, 2.2);
    c.fillStyle = '#fb7185';
    c.fillRect(7.2, -3.2, 1.8, 1.8);
  },

  frog(c) {
    // Задняя лапа
    c.fillStyle = '#16a34a';
    c.beginPath();
    c.ellipse(-3, 5.5, 5, 3.2, 0.25, 0, Math.PI * 2);
    c.fill();
    c.fillRect(-7, 8, 5, 2.2);
    // Тело
    c.fillStyle = '#4ade80';
    c.beginPath();
    c.ellipse(0, 1.5, 7.5, 6.2, -0.15, 0, Math.PI * 2);
    c.fill();
    // Передняя лапа
    c.fillStyle = '#16a34a';
    c.fillRect(3.5, 5, 2.5, 5);
    c.fillRect(3.5, 8.5, 4, 2);
    // Выпуклый глаз
    c.fillStyle = '#16a34a';
    c.beginPath();
    c.arc(3, -5, 3.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(3.4, -5, 1.8, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#000000';
    c.fillRect(3.8, -5.7, 1.5, 1.6);
    // Рот
    c.strokeStyle = '#14532d';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(3, 0.5); c.lineTo(7.2, 0);
    c.stroke();
  },

  gordon(c) {
    // Ноги в HEV-ботинках
    c.fillStyle = '#1c1917';
    c.fillRect(-4, 4, 3.5, 7);
    c.fillRect(1, 4, 3.5, 7);
    c.fillStyle = '#ea580c';
    c.fillRect(-4, 8, 4.5, 3);
    c.fillRect(1, 8, 4.5, 3);
    // HEV-бронежилет (торс)
    c.fillStyle = '#ea580c';
    c.fillRect(-5, -4, 10, 9);
    c.fillStyle = '#1c1917';
    c.fillRect(-5, -4, 3.5, 9);
    // Вытянутая вперёд рука
    c.fillStyle = '#c2410c';
    c.fillRect(1, -1.5, 7, 3);
    // Голова в профиль
    c.fillStyle = '#f3cba0';
    c.beginPath();
    c.arc(0.5, -7, 4.5, 0, Math.PI * 2);
    c.fill();
    // Волосы и борода
    c.fillStyle = '#3f2a14';
    c.beginPath();
    c.arc(-0.5, -7.8, 4.6, Math.PI * 0.75, Math.PI * 2.05);
    c.fill();
    c.fillRect(2, -5.5, 3, 3.2);
    // Очки
    c.fillStyle = '#e2e8f0';
    c.fillRect(2.2, -8.5, 3, 2.2);
    c.fillStyle = '#0f172a';
    c.fillRect(2.8, -8.1, 1.8, 1.4);
  },

  ghost(c) {
    c.fillStyle = '#e0f2fe';
    c.beginPath();
    c.arc(0, -3, 7.5, Math.PI, 0);
    c.lineTo(7.5, 8.5);
    c.lineTo(4.5, 6);
    c.lineTo(1.5, 9.5);
    c.lineTo(-1.5, 6);
    c.lineTo(-4.5, 9.5);
    c.lineTo(-7.5, 7);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(125, 211, 252, 0.7)';
    c.lineWidth = 1;
    c.stroke();
    // Глаз и рот смотрят вправо (+X)
    c.fillStyle = '#0f172a';
    c.fillRect(2.2, -5, 2.8, 3);
    c.fillRect(4.5, -0.5, 2, 2.5);
  },

  pacman(c) {
    c.fillStyle = '#facc15';
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 9.5, 0.52, Math.PI * 2 - 0.52);
    c.closePath();
    c.fill();
    c.fillStyle = '#111827';
    c.beginPath();
    c.arc(2, -4.8, 1.5, 0, Math.PI * 2);
    c.fill();
  },

  fridge(c) {
    // Ножки
    c.fillStyle = '#475569';
    c.fillRect(-5.5, 9.5, 2.5, 1.5);
    c.fillRect(3, 9.5, 2.5, 1.5);
    // Корпус холодильника сбоку
    c.fillStyle = '#f1f5f9';
    c.fillRect(-6.5, -10.5, 13, 20.5);
    // Задняя тень (-X)
    c.fillStyle = '#cbd5e1';
    c.fillRect(-6.5, -10.5, 3, 20.5);
    // Передняя кромка дверцы (+X)
    c.fillStyle = '#e2e8f0';
    c.fillRect(4.5, -10.5, 2, 20.5);
    // Разделение морозилки и основной камеры
    c.fillStyle = '#94a3b8';
    c.fillRect(-6.5, -3.5, 13, 1);
    // Серые ручки справа (+X)
    c.fillStyle = '#64748b';
    c.fillRect(6.5, -8, 1.8, 3.5);
    c.fillRect(6.5, -1.5, 1.8, 6);
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 1;
    c.strokeRect(-6.5, -10.5, 13, 20.5);
  },

  canister(c) {
    // Красный корпус канистры сбоку
    c.fillStyle = '#dc2626';
    c.beginPath();
    c.moveTo(-7, -8);
    c.lineTo(3, -8);
    c.lineTo(7, -4);
    c.lineTo(7, 10);
    c.lineTo(-7, 10);
    c.closePath();
    c.fill();
    // Тёмная боковая тень (-X)
    c.fillStyle = '#991b1b';
    c.fillRect(-7, -8, 2.5, 18);
    // Штампованное ребро X
    c.strokeStyle = '#991b1b';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-3.5, -2); c.lineTo(3.5, 6);
    c.moveTo(3.5, -2); c.lineTo(-3.5, 6);
    c.stroke();
    // Белая ручка сверху
    c.fillStyle = '#ffffff';
    c.fillRect(-5, -11, 7, 3);
    c.fillStyle = '#dc2626';
    c.fillRect(-3.8, -10, 4.6, 1.6);
    // Белый носик (+X)
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(4.5, -7);
    c.lineTo(9.5, -9.5);
    c.lineTo(10.8, -7.2);
    c.lineTo(6.5, -4.5);
    c.closePath();
    c.fill();
  },

  stool(c) {
    // Ножки сбоку
    c.strokeStyle = '#c9a877';
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(-4.5, -3); c.lineTo(-6.5, 10.5);
    c.moveTo(4.5, -3); c.lineTo(6.5, 10.5);
    c.stroke();
    // Поперечина
    c.strokeStyle = '#b08d57';
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-5.5, 4); c.lineTo(5.5, 4);
    c.stroke();
    // Сиденье сверху
    c.fillStyle = '#f5e6c8';
    c.fillRect(-8.5, -7, 17, 4.5);
    c.strokeStyle = '#d6bd8f';
    c.lineWidth = 1;
    c.strokeRect(-8.5, -7, 17, 4.5);
    // Метка направления (+X)
    c.fillStyle = '#b08d57';
    c.fillRect(5.5, -6, 3, 2.5);
  },

  astro(c) {
    // Рюкзак жизнеобеспечения (-X)
    c.fillStyle = '#94a3b8';
    c.fillRect(-8.5, -4, 4.5, 10);
    // Ботинки и ноги
    c.fillStyle = '#e2e8f0';
    c.fillRect(-4, 5, 3.2, 5.5);
    c.fillRect(0.8, 5, 3.2, 5.5);
    c.fillStyle = '#f97316';
    c.fillRect(-4, 8.8, 4, 2);
    c.fillRect(0.8, 8.8, 4, 2);
    // Скафандр
    c.fillStyle = '#f8fafc';
    c.fillRect(-4.5, -3.5, 9, 9);
    // Оранжевая полоса
    c.fillStyle = '#f97316';
    c.fillRect(-4.5, 1, 9, 1.8);
    // Вытянутая рука (+X)
    c.fillStyle = '#e2e8f0';
    c.fillRect(1, -1, 6.5, 2.8);
    // Шлем
    c.fillStyle = '#f1f5f9';
    c.beginPath();
    c.arc(0.5, -6.5, 5.5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 1;
    c.stroke();
    // Стекло визора (+X)
    c.fillStyle = '#0ea5e9';
    c.beginPath();
    c.ellipse(3.3, -6.5, 2.8, 3.4, 0, 0, Math.PI * 2);
    c.fill();
    // Блик
    c.fillStyle = 'rgba(255, 255, 255, 0.78)';
    c.fillRect(3.2, -8.5, 1.4, 1.8);
  }
};

function drawCustomCharacter(targetCtx, angle, skin, scale = 1.0, viewMode = 'topdown', facing = 1) {
  targetCtx.save();
  if (viewMode === 'side') {
    const dir = facing < 0 ? -1 : 1;
    targetCtx.scale(dir * scale, scale);
    targetCtx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    targetCtx.beginPath();
    targetCtx.ellipse(0, 10.5, 7.5, 2.2, 0, 0, Math.PI * 2);
    targetCtx.fill();
    const drawer = SKIN_DRAWERS_SIDE[skin.type] || SKIN_DRAWERS[skin.type];
    if (drawer) drawer(targetCtx);
  } else {
    targetCtx.rotate(angle);
    targetCtx.scale(scale, scale);

    // Тень
    targetCtx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    targetCtx.beginPath();
    targetCtx.ellipse(0, 1, 9, 8, 0, 0, Math.PI * 2);
    targetCtx.fill();

    const drawer = SKIN_DRAWERS[skin.type];
    if (drawer) drawer(targetCtx);
  }
  targetCtx.restore();
}
