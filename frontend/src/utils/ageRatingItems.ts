const AGE_RATING_SYSTEMS: { system: string; ratings: string[] }[] = [
  { system: "ESRB", ratings: ["RP", "EC", "E", "E10", "T", "M", "AO"] },
  { system: "PEGI", ratings: ["3", "7", "12", "16", "18"] },
  { system: "CERO", ratings: ["A", "B", "C", "D", "Z"] },
  { system: "USK", ratings: ["0", "6", "12", "16", "18"] },
  { system: "GRAC", ratings: ["All", "12", "15", "18", "Testing"] },
  {
    system: "CLASS_IND (Brazil)",
    ratings: ["L", "10", "12", "14", "16", "18"],
  },
  {
    system: "ACB (Australia)",
    ratings: ["G", "PG", "M", "MA15", "R18", "RC"],
  },
];

export const AGE_RATING_ITEMS = AGE_RATING_SYSTEMS.flatMap(
  ({ system, ratings }) => ratings.map((r) => `${system} - ${r}`),
);
