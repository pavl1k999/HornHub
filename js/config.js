/* ============================================================
   FLY CLOUD — настройки магазина
   ------------------------------------------------------------
   Всё, что владелец меняет без программиста, собрано здесь.
   Подробная инструкция — в README.md.
   ============================================================ */
window.FC_CONFIG = {

  // ── Связь ────────────────────────────────────────────────
  // Ник менеджера в Telegram (без @). Сюда уходит заказ и ведёт кнопка «Написать менеджеру».
  manager: '',

  // Язык, на котором менеджер получает текст заказа: 'ru' | 'ua' | 'en'
  orderLang: 'ru',

  // ── Данные ───────────────────────────────────────────────
  // Google-таблица с каталогом (README → «Каталог в Google-таблице»).
  // Пока пусто — товары берутся из списка catalog ниже.
  sheetUrl: '',

  // Необязательно: адрес скрипта таблицы (backend/flycloud.gs). Если указан, заказ сразу
  // записывается в таблицу «Заказы», а менеджер и покупатель получают сообщение от бота.
  // Пусто — заказ отправляется текстом в чат менеджеру.
  orderApi: '',

  // ── Доступ ───────────────────────────────────────────────
  // Техобслуживание: true — покупатели видят только экран «Скоро вернёмся».
  // (То же самое включает атрибут data-maintenance у <html> в index.html.)
  maintenance: false,

  // Владельцы: номер аккаунта Telegram (не ник). Видят магазин всегда, даже на техобслуживании.
  owners: [],

  // true — магазин открывается только внутри Telegram.
  telegramOnly: false,

  // Языки приложения Telegram, для которых магазин открыт, например ['uk', 'ru', 'en'].
  // Пустой список — открыт для всех.
  allowedLangs: [],

  // ── Деньги ───────────────────────────────────────────────
  // Цены в каталоге указываются в базовой валюте (base). rate — курс к базовой.
  currency: {
    base: 'PLN',
    list: {
      PLN: { rate: 1,    symbol: 'zł', decimals: 0 },
      EUR: { rate: 0.23, symbol: '€',  decimals: 2 },
      UAH: { rate: 10.4, symbol: '₴',  decimals: 0 },
    },
  },

  // ── Получение заказа ─────────────────────────────────────
  delivery: {
    // Курьер: районы и стоимость доставки. fee: 0 — бесплатно.
    // freeFrom — от какой суммы доставка бесплатная везде (0 — правило не действует).
    // Убрать доставку совсем — courier: null.
    courier: {
      zones: [
        { name: 'Центр', fee: 0 },
        { name: 'Север', fee: 10 },
        { name: 'Юг',    fee: 10 },
      ],
      freeFrom: 150,
    },
    // Самовывоз: точки выдачи. Убрать самовывоз — pickup: null.
    pickup: {
      points: [
        { name: 'Fly Cloud Point', note: 'Адрес пришлёт менеджер' },
      ],
    },
    // Минимальная сумма заказа (0 — без ограничения)
    minOrder: 0,
  },

  // Когда удобно получить: 'asap' — «как можно скорее», остальное — как написано
  slots: ['asap', '12:00–15:00', '15:00–18:00', '18:00–22:00'],

  // Способы оплаты: 'cash' — наличные, 'card' — карта / BLIK, 'transfer' — перевод
  payments: ['cash', 'card', 'transfer'],

  // ── Каталог (запасной) ───────────────────────────────────
  // Работает, пока не подключена Google-таблица. Демо-ассортимент — замените своим.
  //   id       — латиницей, не меняйте после запуска (по нему хранятся корзины покупателей)
  //   category — liquid (жидкости), disposable (одноразки), pod (pod-системы), cartridge (картриджи)
  //   price    — цена, oldPrice — старая цена (зачёркнутая), можно не указывать
  //   badge    — 'hit' (хит) или 'new' (новинка), можно не указывать
  //   flavors  — вкусы / цвета / варианты; soldOut — каких сейчас нет
  //   Свой вариант с фото или ценой: { name: 'Mango Ice', img: 'assets/photos/mango.webp', price: 40 }
  catalog: [
    {
      id: 'elf-liq', name: 'Elf Liq', category: 'liquid', spec: '30 ml · 50 mg',
      price: 45, oldPrice: 55, badge: 'hit',
      flavors: [
        'Spearmint', 'Pineapple Colada', 'Blue Razz Lemonade', 'Strawberry Banana',
        'Sour Watermelon Gummy', 'Green Grape Rose', 'Blackcurrant Aniseed', 'Pink Lemonade Soda',
        'Apple Pear', 'Grape Cherry',
      ],
      soldOut: ['Grape Cherry'],
    },
    {
      id: 'chaser-lux', name: 'Chaser Lux', category: 'liquid', spec: '30 ml · 50 mg',
      price: 45, oldPrice: 55,
      flavors: [
        'Strawberry Cream', 'Kiwi Passion Guava', 'Coconut Melon', 'Berry Lemonade',
        'Watermelon Raspberry', 'Sour Apple', 'Energetic', 'Grape Mint',
      ],
      soldOut: ['Energetic'],
    },
    {
      id: 'vozol-salt', name: 'Vozol Salt', category: 'liquid', spec: '30 ml · 50 mg',
      price: 42, badge: 'new',
      flavors: [
        'Mint Ice', 'Strawberry Kiwi', 'Pomegranate Lemonade', 'Watermelon Bubblegum',
        'Purple Candy', 'Dragon Fruit Banana Cherry', 'Grape Ice',
      ],
      soldOut: [],
    },
    {
      id: 'elf-king-40k', name: 'Elf King 40k', category: 'disposable', spec: '40 000 puffs · 2%',
      price: 85, oldPrice: 110, badge: 'hit',
      flavors: ['Blue Razz Ice', 'Sour Apple Ice', 'Sour Pineapple Ice', 'Sour Strawberry Dragonfruit', 'Milky Oolong'],
      soldOut: ['Milky Oolong'],
    },
    {
      id: 'vozol-rave-40k', name: 'Vozol Rave 40k', category: 'disposable', spec: '40 000 puffs · 2%',
      price: 85, oldPrice: 110,
      flavors: ['Mango Ice', 'Watermelon Bubblegum', 'Strawberry Mango', 'Kiwi Passion Fruit', 'Grape Ice'],
      soldOut: [],
    },
    {
      id: 'lost-mary-30k', name: 'Lost Mary 30k', category: 'disposable', spec: '30 000 puffs · 2%',
      price: 75, badge: 'new',
      flavors: ['Peach Ice', 'Cherry Cola', 'Lemon Lime', 'Blueberry Raspberry', 'Cotton Candy'],
      soldOut: ['Cherry Cola'],
    },
    {
      id: 'xros-6-mini', name: 'Vaporesso XROS 6 Mini', category: 'pod', spec: '1000 mAh · 2 ml',
      price: 150, oldPrice: 180,
      flavors: ['Black', 'Silver', 'Ice Blue', 'Rose Pink'],
      soldOut: ['Rose Pink'],
    },
    {
      id: 'xros-cartridge', name: 'XROS Cartridge', category: 'cartridge', spec: '2 ml · 1 pc',
      price: 30, oldPrice: 35,
      flavors: ['0.6 Ω', '0.8 Ω', '1.2 Ω'],
      soldOut: [],
    },
  ],
};
