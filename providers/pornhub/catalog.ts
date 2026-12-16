// Pornhub catalog.
//
// Pornhub renders its video grid client-side, so listings come from the public
// webmasters JSON API. Filter values are "ordering:<x>" / "category:<slug>"
// pairs; posts.ts turns them into the matching query parameters.

export const catalog = [
  { title: "Most Viewed", filter: "ordering:mostviewed" },
  { title: "Newest", filter: "ordering:newest" },
  { title: "Hottest", filter: "ordering:hottest" },
  { title: "Top Rated", filter: "ordering:rating" },
  { title: "Longest", filter: "ordering:longest" },
];

export const genres = [
  { title: "Amateur", filter: "category:amateur" },
  { title: "Anal", filter: "category:anal" },
  { title: "Asian", filter: "category:asian" },
  { title: "BBW", filter: "category:bbw" },
  { title: "BDSM", filter: "category:bdsm" },
  { title: "Big Tits", filter: "category:big-tits" },
  { title: "Blonde", filter: "category:blonde" },
  { title: "Brunette", filter: "category:brunette" },
  { title: "Compilation", filter: "category:compilation" },
  { title: "Creampie", filter: "category:creampie" },
  { title: "Ebony", filter: "category:ebony" },
  { title: "Fetish", filter: "category:fetish" },
  { title: "HD Porn", filter: "category:hd-porn" },
  { title: "Indian", filter: "category:indian" },
  { title: "Interracial", filter: "category:interracial" },
  { title: "Japanese", filter: "category:japanese" },
  { title: "Latina", filter: "category:latina" },
  { title: "Lesbian", filter: "category:lesbian" },
  { title: "Mature", filter: "category:mature" },
  { title: "MILF", filter: "category:milf" },
  { title: "POV", filter: "category:pov" },
  { title: "Public", filter: "category:public" },
  { title: "Squirt", filter: "category:squirt" },
  { title: "Teen (18+)", filter: "category:teen" },
  { title: "Threesome", filter: "category:threesome" },
  { title: "VR Porn", filter: "category:vr-porn" },
];
