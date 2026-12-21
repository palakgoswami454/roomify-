// Product colour words → approximate RGB hex (mirrors backend/app/services/recommender/colour.py).
const WORDS = {
  "off-white": "#EEE9DF", "chalk white": "#F2F0EA", white: "#F2F2EE", ivory: "#F2EBDD", cream: "#EFE6D2",
  oatmeal: "#D9CDB8", "light beige": "#E4D8C3", "grey-beige": "#B8AE9C", "dark grey-beige": "#968C7C",
  beige: "#D8C8AE", "warm sand": "#D6C2A1", stone: "#C9C2B5", "natural ash": "#CDB894", ash: "#CDB894",
  birch: "#D9C4A0", "natural oak": "#C4A070", oak: "#B89467", natural: "#CBB58F", "light grey": "#C8C8C4",
  "cement grey": "#9A9A95", galvanised: "#A7A9A8", "grey-green": "#8C9884", "grey-turquoise": "#6E8C8A",
  "dark grey": "#4A4A4A", grey: "#8C8C8C", anthracite: "#3C3F41", charcoal: "#3A3A38", graphite: "#4B4E52",
  "matte black": "#262626", "black-brown": "#3B2F2A", "black-blue": "#282E3C", black: "#222222",
  "medium brown": "#8A6446", "light brown": "#AA805A", "brown walnut": "#5E4430", walnut: "#5E4430",
  caramel: "#B07A45", "warm brown": "#785237", brown: "#7B5A40", rust: "#9B4A2C", terracotta: "#B9643F",
  "dark yellow": "#B8902F", mustard: "#C99A2E", yellow: "#D9B44A", "champagne gold": "#D8C39A",
  gold: "#B8954A", brass: "#B8954A", red: "#A33B32", pink: "#D6A0A0", "pale green": "#BFD0B5",
  "dark green": "#2F4A3A", "deep olive": "#4A5233", emerald: "#1F6B4E", moss: "#6E7B4A", green: "#5E7A54",
  "dark blue": "#24364F", indigo: "#3B4A7A", blue: "#3E5C8A",
};
const ORDERED = Object.keys(WORDS).sort((a, b) => b.length - a.length);

export function colourHex(text, fallback = "#C8B69A") {
  const first = (text ?? "").toLowerCase().split("/")[0];
  const phrase = ORDERED.find((p) => first.includes(p));
  return phrase ? WORDS[phrase] : fallback;
}

/** Second colour in "Black / oak" style descriptions (e.g. legs or a frame), if any. */
export function accentHex(text) {
  const parts = (text ?? "").toLowerCase().split("/");
  if (parts.length < 2) return null;
  const phrase = ORDERED.find((p) => parts[1].includes(p));
  return phrase ? WORDS[phrase] : null;
}
