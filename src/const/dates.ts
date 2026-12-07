/**
 * @file src/const/dates.ts
 * @desc Month names and the word for an ongoing role, per resume language. Copied from the
 *       `write` section of the site's lexicon files; keep them in step when a translator changes
 *       one there.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */
import { type DateWords, ENGLISH_DATES } from "@dokimasia/render";

/** Date words by language code. */
export const DATES: Record<string, DateWords> = {
  en: ENGLISH_DATES,
  es: {
    months: [
      "ene.",
      "feb.",
      "mar.",
      "abr.",
      "may.",
      "jun.",
      "jul.",
      "ago.",
      "sept.",
      "oct.",
      "nov.",
      "dic.",
    ],
    present: "actualidad",
  },
  fr: {
    months: [
      "janv.",
      "févr.",
      "mars",
      "avr.",
      "mai",
      "juin",
      "juil.",
      "août",
      "sept.",
      "oct.",
      "nov.",
      "déc.",
    ],
    present: "aujourd'hui",
  },
  de: {
    months: [
      "Jan.",
      "Feb.",
      "März",
      "Apr.",
      "Mai",
      "Juni",
      "Juli",
      "Aug.",
      "Sept.",
      "Okt.",
      "Nov.",
      "Dez.",
    ],
    present: "heute",
  },
  pt: {
    months: [
      "jan.",
      "fev.",
      "mar.",
      "abr.",
      "mai.",
      "jun.",
      "jul.",
      "ago.",
      "set.",
      "out.",
      "nov.",
      "dez.",
    ],
    present: "atual",
  },
  it: {
    months: [
      "gen.",
      "feb.",
      "mar.",
      "apr.",
      "mag.",
      "giu.",
      "lug.",
      "ago.",
      "set.",
      "ott.",
      "nov.",
      "dic.",
    ],
    present: "oggi",
  },
  nl: {
    months: [
      "jan.",
      "feb.",
      "mrt.",
      "apr.",
      "mei",
      "jun.",
      "jul.",
      "aug.",
      "sep.",
      "okt.",
      "nov.",
      "dec.",
    ],
    present: "heden",
  },
};
