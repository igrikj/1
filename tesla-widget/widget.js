// Где Tesla: запоминает место парковки и показывает направление (север сверху) и расстояние до машины.
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    main: (label, action, args, o = {}) => Button({ action, args }, pill(label, ground, { height: 40, padding: { horizontal: 16 }, background: ink, ...o })),
    quiet: (label, action, args, o = {}) => Button({ action, args }, pill(label, ink, { height: 32, padding: { horizontal: 12 }, border: { color: { color: ink, opacity: 0.2 }, width: 1 }, ...o })),
    round: (icon, label, action, args, o = {}) => Button({ action, args }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o })),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };

const S = system({ ground: { light: "#C0D4FE", dark: "#152448" }, well: { light: "#A8C4FE", dark: "#21335E" }, ink: { light: "#111E3B", dark: "#ECF2FE" }, gray: { light: "#111E3BBF", dark: "#ECF2FEB8" }, accent: { light: "#1B3D9C", dark: "#ADC7FF" }, muted: { light: "#111E3BB8", dark: "#ECF2FE9E" } });
const SIDES = ["север", "северо-восток", "восток", "юго-восток", "юг", "юго-запад", "запад", "северо-запад"];
const SHORT = ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"];
const NF = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const rad = d => d * Math.PI / 180;

// Расстояние (м) и азимут (° от севера по часовой) от точки a до точки b.
const geo = (a, b) => {
  const p1 = rad(a.lat), p2 = rad(b.lat), dp = p2 - p1, dl = rad(b.lon - a.lon);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return { dist: 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h))), deg: (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 };
};
const metric = u => u.system === "metric";
const say = (m, u) => {
  if (metric(u)) return m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + " м" : NF.format(m < 10000 ? m / 1000 : Math.round(m / 1000)) + " км";
  const ft = m * 3.28084;
  return ft < 1000 ? Math.max(10, Math.round(ft / 10) * 10) + " фт" : NF.format(ft / 5280) + " ми";
};

// Что показать сейчас: none (место не сохранено), wait (нет вашей геопозиции), near (ближе точности), far.
const info = ctx => {
  const { car, me } = ctx.state, u = ctx.units;
  if (!car) return { kind: "none", value: "Нет места", line: "не сохранено", short: "" };
  if (!me) return { kind: "wait", value: "Нет GPS", line: "нет геопозиции", short: "" };
  const g = geo(me, car), unc = Math.max(15, (car.acc || 0) + (me.acc || 0)), i = Math.round(g.deg / 45) % 8;
  if (g.dist <= unc) return { kind: "near", value: "Рядом", line: "в пределах " + say(unc, u), short: "", unc };
  return { kind: "far", value: say(g.dist, u), line: SIDES[i], short: SHORT[i], deg: g.deg, dist: g.dist, unc, walk: Math.max(1, Math.round(g.dist / 80)) };
};

// Циферблат: кольцо, север сверху, стрелка на машину.
const dial = (d, inf) => {
  const lw = Math.max(5, Math.round(d * 0.06)), letter = d >= 100, tip = (lw + (letter ? 26 : 8)) / d, w = 0.075;
  return ZStack({ width: d, height: d },
    Circle({ stroke: { color: S.ink, opacity: 0.15 }, lineWidth: lw, width: d - lw, height: d - lw }),
    letter ? Text("С", { font: 13, weight: "bold", color: S.gray, width: d, height: d, frameAlign: "top", padding: { top: lw + 6 } })
      : Capsule({ fill: S.accent, width: 4, height: lw + 6, frameAlign: "top", maxHeight: "infinity" }),
    inf.kind === "far"
      ? Path({ d: [["M", 0.5, tip], ["L", 0.5 + w, 0.5], ["L", 0.5, 0.58], ["L", 0.5 - w, 0.5], ["Z"]], fill: S.accent, width: d, height: d, rotation: inf.deg, privacy: true, label: "Стрелка на " + inf.line })
      : !letter ? Circle({ fill: S.accent, width: Math.round(d * 0.22), height: Math.round(d * 0.22) })
      : Icon("car", { font: Math.max(28, Math.round(d * 0.3)), style: "fill", color: inf.kind === "near" ? S.accent : S.gray, label: inf.kind === "near" ? "Машина рядом" : "Машина не отмечена" }),
    inf.kind === "far" ? Circle({ fill: S.ink, width: Math.max(6, d * 0.07), height: Math.max(6, d * 0.07) }) : null);
};

const route = car => "https://maps.apple.com/?daddr=" + (car ? car.lat.toFixed(6) + "," + car.lon.toFixed(6) : "0,0") + "&dirflg=w";
const routeLink = (car, h, wide) => Link(route(car), HStack({ spacing: 6, height: h, padding: { horizontal: wide ? 12 : 0 }, width: wide ? undefined : h, clip: "capsule", border: { color: { color: S.ink, opacity: 0.2 }, width: 1 }, hidden: !car },
  Icon("person-simple-walk", { font: 17, weight: "semibold", color: S.ink, label: "Маршрут пешком" }), wide ? S.t("Маршрут", 15, "semibold", { padding: { trailing: 4 } }) : null));
const refresh = () => S.round("arrow-clockwise", "Обновить", "refresh", {}, { frameAlign: "topTrailing" });
const stale = ctx => ctx.state.me && ctx.now - ctx.state.me.at > 30 * 60000;

const facts = (ctx, inf, rows) => {
  const car = ctx.state.car, cell = (label, value) => rows
    ? HStack({ height: 44, maxWidth: "infinity" }, S.second(label, 15), Spacer(), value)
    : VStack({ align: "leading", spacing: 4, ...LEFT }, S.second(label, 13), value);
  const v = (s, o = {}) => S.t(s, 15, "semibold", { monospacedDigit: true, ...o });
  return [
    cell("Оставлена", car ? Text({ date: car.at, style: "relative" }, { font: 15, weight: "semibold", color: S.ink, lineLimit: 1, fixedSize: rows }) : v("—")),
    cell("Пешком", v(inf.kind === "far" ? "≈ " + inf.walk + " мин" : inf.kind === "near" ? "рядом" : "—", { privacy: true })),
    cell("Точность", v(inf.unc ? "± " + say(inf.unc, ctx.units) : "—")),
  ];
};

widget = {
  layout: 2,
  initialState: { car: null, me: null },
  refreshMinutes: 15,
  async load(ctx) {
    let p;
    try { p = await location.current({ maxAge: 60, precise: true }); }
    catch (e) { if (ctx.state.me) { ctx.state.me = null; return; } throw e; }
    ctx.state.me = { lat: p.latitude, lon: p.longitude, acc: Math.round(p.accuracy || 0), at: p.timestamp || ctx.now };
  },
  actions: {
    async park(ctx) {
      const p = await location.current({ maxAge: 20, precise: true });
      const spot = { lat: p.latitude, lon: p.longitude, acc: Math.round(p.accuracy || 0), at: ctx.now };
      ctx.state.car = spot;
      ctx.state.me = { ...spot, at: p.timestamp || ctx.now };
    },
    async refresh(ctx) { await widget.load(ctx); },
  },
  render(ctx) {
    const f = ctx.family, W = ctx.width, H = ctx.height, inf = info(ctx), car = ctx.state.car;
    const root = { ...S.root, design: "rounded", spacing: 0 };
    const words = inf.kind === "none" || inf.kind === "wait";
    const heroValue = font => S.t(inf.value, words ? (f === "small" ? 17 : f === "extraLarge" || f === "extraWide" ? 28 : 20) : font, "bold", { contentTransition: "numericText", accentable: true, privacy: !words, ...LEFT });
    if (f === "small") {
      const park = Button({ action: "park" }, Icon("map-pin", { font: 17, weight: "bold", color: S.ground, label: "Запомнить место", width: 40, height: 40, background: S.ink, clip: "circle" }));
      return VStack({ ...root, align: "leading" },
        HStack({ align: "top", maxWidth: "infinity" }, dial(64, inf), Spacer(), park),
        Spacer({ minLength: 4 }),
        S.second(inf.short ? "Tesla · " + inf.short : "Tesla", 15, LEFT),
        heroValue(28));
    }
    const column = (font, extra) => VStack({ align: "leading", spacing: 0, ...LEFT },
      S.second(f === "medium" ? "Tesla" : "До машины", 15, LEFT),
      heroValue(font),
      S.second(inf.line, 15, { privacy: inf.kind === "far", minScale: 0.8, padding: { top: words ? 10 : 4 }, ...LEFT }),
      extra);
    const parkWide = (label, h, icon = "map-pin") => S.main(label, "park", {}, { icon, height: h, maxWidth: "infinity" });
    if (f === "medium") {
      const D = Math.min(H - 40, 112);
      return HStack({ ...root, align: "center", spacing: 16 },
        dial(D, inf),
        ZStack({ align: "topTrailing", ...FULL },
          VStack({ align: "leading", spacing: 0, ...FULL },
            column(28),
            Spacer({ minLength: 8 }),
            HStack({ spacing: 8, maxWidth: "infinity" }, parkWide("Запомнить", 36, null), routeLink(car, 36, false))),
          refresh()));
    }
    const header = (title = "Tesla") => HStack({ height: 32, maxWidth: "infinity" }, S.t(title, 17, "semibold", LEFT), refresh());
    const old = stale(ctx) ? HStack({ spacing: 4, padding: { top: 6 } }, S.second("GPS", 13, { color: S.muted }), Text({ date: ctx.state.me.at, style: "relative" }, { font: 13, color: S.muted, lineLimit: 1 })) : null;
    const buttons = (h, wide) => HStack({ spacing: 8, maxWidth: "infinity" }, parkWide("Запомнить место", h), routeLink(car, h, wide));
    if (f === "extraWide") {
      const colW = (W - 40 - 32) / 2, D = Math.min(colW - 190, H - 40 - 48);
      return HStack({ ...root, align: "top", spacing: 32 },
        VStack({ align: "leading", spacing: 0, width: colW, maxHeight: "infinity" }, S.t("Tesla", 17, "semibold", { height: 32, ...LEFT }), Spacer({ minLength: 8 }),
          HStack({ spacing: 16, maxWidth: "infinity" }, dial(D, inf), column(34, old)), Spacer({ minLength: 8 })),
        VStack({ align: "leading", spacing: 0, width: colW, maxHeight: "infinity" }, header("Парковка"),
          facts(ctx, inf, true), Spacer({ minLength: 8 }), buttons(40, false)));
    }
    if (f === "extraLarge") {
      const D = Math.min(W - 40, H - 40 - 272);
      return VStack({ ...root, align: "leading" }, header(), Spacer({ minLength: 8 }),
        HStack({ maxWidth: "infinity" }, dial(D, inf)), Spacer({ minLength: 12 }),
        column(34, old), Spacer({ minLength: 12 }),
        HStack({ align: "top", spacing: 12, maxWidth: "infinity" }, facts(ctx, inf, false)), Spacer({ minLength: 12 }),
        buttons(40, false));
    }
    const D = Math.min(W - 40 - 156, H - 40 - 150);
    return VStack({ ...root, align: "leading" }, header(), Spacer({ minLength: 8 }),
      HStack({ spacing: 16, maxWidth: "infinity" }, dial(D, inf), column(34, old)), Spacer({ minLength: 12 }),
      HStack({ align: "top", spacing: 12, maxWidth: "infinity" }, facts(ctx, inf, false)), Spacer({ minLength: 12 }),
      buttons(40, false));
  },
  leftOut: { small: ["refresh"] },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const inf = info(ctx); return VStack({ spacing: 0 },
      Text(inf.kind === "far" ? inf.short : "Tesla", { font: 13, color: "secondary", lineLimit: 1 }),
      Text(inf.kind === "far" ? inf.value : inf.kind === "near" ? "Рядом" : "—", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6, privacy: inf.kind === "far" })); },
    rectangular: ctx => { const inf = info(ctx), car = ctx.state.car; return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text("Tesla", { font: 15, weight: "semibold", lineLimit: 1 }),
      Text(inf.kind === "far" ? inf.value + " · " + inf.line : inf.kind === "near" ? "Рядом" : inf.line, { font: 15, lineLimit: 1, minScale: 0.6, privacy: inf.kind === "far" }),
      car ? HStack({ spacing: 4 }, Text("оставлена", { font: 15, color: "secondary", lineLimit: 1 }), Text({ date: car.at, style: "time" }, { font: 15, color: "secondary", lineLimit: 1, fixedSize: true })) : null); },
    inline: ctx => { const inf = info(ctx); return Text(inf.kind === "far" ? "Tesla " + inf.value + " " + inf.short : inf.kind === "near" ? "Tesla рядом" : "Tesla: нет места"); },
  },
  control: ctx => ({ title: "Запомнить", value: ctx.state.car ? "Место есть" : "Нет места", icon: "car", action: "park" }),
};
