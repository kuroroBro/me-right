// Question data only: no logic. See js/game.js makeQuestion() for the shapes.
//   b(category, question, rightAnswer, wrongAnswer)          2 choices, non-number answer
//   n(category, question, answer, [3 wrong numbers], unit?)  4 choices, number answer
// Theme: Japan and the Philippines. Only facts with a settled answer.
// tests/questions.test.mjs checks that no two wrong numbers are the same distance
// from the answer (so ranks never tie). The earlier general-knowledge pool is in git history.

const b = (c, q, r, w) => ({ t: "b", c, q, r, w });
const n = (c, q, a, w, u = "") => ({ t: "n", c, q, a, w, u });

export const BINARY = [
  // ---- Japan: places ----
  b("Japan · Places", "What is the capital of Japan?", "Tokyo", "Kyoto"),
  b("Japan · Places", "Which is Japan's highest mountain?", "Mount Fuji", "Mount Aso"),
  b("Japan · Places", "Which is the largest of Japan's four main islands?", "Honshu", "Hokkaido"),
  b("Japan · Places", "Which is Japan's largest lake?", "Lake Biwa", "Lake Kasumigaura"),
  b("Japan · Places", "Which Japanese city was the capital for over a thousand years, until 1868?", "Kyoto", "Osaka"),
  b("Japan · Places", "Which Japanese city is nicknamed \"the nation's kitchen\"?", "Osaka", "Nagoya"),
  b("Japan · Places", "Which is Japan's largest prefecture by area?", "Hokkaido", "Iwate"),
  b("Japan · Places", "Which Japanese city is famous for the friendly wild deer in its park?", "Nara", "Nikko"),
  b("Japan · Places", "Which Japanese city has the Fushimi Inari shrine with thousands of red torii gates?", "Kyoto", "Nara"),
  b("Japan · Places", "Which Japanese island chain includes Okinawa?", "Ryukyu Islands", "Izu Islands"),
  b("Japan · Places", "On which island is Mount Fuji?", "Honshu", "Kyushu"),
  b("Japan · Places", "Which Japanese city was the first in the world hit by an atomic bomb?", "Hiroshima", "Nagasaki"),
  // ---- Japan: history ----
  b("Japan · History", "Which Japanese city hosted the 1964 Summer Olympics?", "Tokyo", "Osaka"),
  b("Japan · History", "Which Japanese city hosted the 1972 Winter Olympics?", "Sapporo", "Nagano"),
  b("Japan · History", "Which came first: the Edo period or the Meiji period?", "Edo period", "Meiji period"),
  b("Japan · History", "Who founded the Tokugawa shogunate in 1603?", "Tokugawa Ieyasu", "Oda Nobunaga"),
  b("Japan · History", "Which American commodore sailed into Edo Bay in 1853?", "Matthew Perry", "Townsend Harris"),
  // ---- Japan: culture and food ----
  b("Japan · Culture", "Which Japanese sport has wrestlers called rikishi?", "Sumo", "Judo"),
  b("Japan · Culture", "Which Japanese martial art's name means \"empty hand\"?", "Karate", "Judo"),
  b("Japan · Culture", "Which traditional Japanese theatre uses stylised masks and very slow movement?", "Noh", "Kabuki"),
  b("Japan · Culture", "What is the Japanese art of flower arranging called?", "Ikebana", "Origami"),
  b("Japan · Culture", "What is the sash worn around a Japanese kimono called?", "Obi", "Geta"),
  b("Japan · Culture", "Which flower is on the Imperial Seal of Japan?", "Chrysanthemum", "Cherry blossom"),
  b("Japan · Culture", "Which powdered green tea is used in the Japanese tea ceremony?", "Matcha", "Oolong"),
  b("Japan · Culture", "Which dog breed comes from Japan?", "Shiba Inu", "Beagle"),
  b("Japan · Culture", "What is Japan's bullet train called?", "Shinkansen", "Shinjuku"),
  b("Japan · Culture", "Which Japanese writing system is mostly used for foreign loanwords?", "Katakana", "Hiragana"),
  b("Japan · Culture", "What does the Japanese word \"konnichiwa\" mean?", "Hello", "Goodbye"),
  b("Japan · Culture", "What does the Japanese word \"arigato\" mean?", "Thank you", "Excuse me"),
  b("Japan · Food", "Which sticky, fermented soybean dish is a Japanese breakfast food?", "Natto", "Tofu"),
  b("Japan · Food", "Which Japanese noodles are made from buckwheat?", "Soba", "Udon"),
  b("Japan · Food", "Which Japanese dish from Osaka is a savoury cabbage pancake?", "Okonomiyaki", "Takoyaki"),
  // ---- Japan: pop culture ----
  b("Japan · Pop", "Which studio made Spirited Away?", "Studio Ghibli", "Toei Animation"),
  b("Japan · Pop", "Which company makes the Super Mario games?", "Nintendo", "Sega"),
  b("Japan · Pop", "Which company created Sonic the Hedgehog?", "Sega", "Nintendo"),
  b("Japan · Pop", "Which company makes the PlayStation?", "Sony", "Panasonic"),
  b("Japan · Pop", "Which anime follows a boy named Monkey D. Luffy?", "One Piece", "Naruto"),
  b("Japan · Pop", "What is Japan's currency?", "Yen", "Won"),
  // ---- Philippines: places ----
  b("Philippines · Places", "What is the capital of the Philippines?", "Manila", "Quezon City"),
  b("Philippines · Places", "Which is the largest island of the Philippines?", "Luzon", "Mindanao"),
  b("Philippines · Places", "Which Philippine island is home to the Puerto Princesa Underground River?", "Palawan", "Cebu"),
  b("Philippines · Places", "Which Philippine volcano in Albay is famous for its almost perfect cone?", "Mayon", "Taal"),
  b("Philippines · Places", "In which Philippine province are the Chocolate Hills?", "Bohol", "Cebu"),
  b("Philippines · Places", "In which Philippine province are the Banaue Rice Terraces?", "Ifugao", "Benguet"),
  b("Philippines · Places", "Which Philippine city is called the \"Queen City of the South\"?", "Cebu City", "Davao City"),
  b("Philippines · Places", "Which city is the \"Summer Capital\" of the Philippines?", "Baguio", "Tagaytay"),
  b("Philippines · Places", "On which Philippine island does the tamaraw, a small wild buffalo, live?", "Mindoro", "Palawan"),
  b("Philippines · Places", "Which sea lies east of the Philippines?", "Philippine Sea", "Arafura Sea"),
  // ---- Philippines: history ----
  b("Philippines · History", "Who is the Philippines' national hero?", "José Rizal", "Emilio Aguinaldo"),
  b("Philippines · History", "Who led the Katipunan, the revolutionary society, as its Supremo?", "Andrés Bonifacio", "José Rizal"),
  b("Philippines · History", "Who defeated Magellan at the Battle of Mactan?", "Lapu-Lapu", "Rajah Humabon"),
  b("Philippines · History", "Which country ruled the Philippines for more than 300 years?", "Spain", "Portugal"),
  b("Philippines · History", "On which date is Philippine Independence Day?", "June 12", "July 4"),
  // ---- Philippines: nature and food ----
  b("Philippines · Nature", "Which is the Philippines' national bird?", "Philippine eagle", "Maya"),
  b("Philippines · Nature", "Which small primate with huge eyes is found on the Philippine island of Bohol?", "Tarsier", "Lemur"),
  b("Philippines · Nature", "Which fruit is the national fruit of the Philippines?", "Mango", "Banana"),
  b("Philippines · Nature", "Which flower is the national flower of the Philippines?", "Sampaguita", "Rose"),
  b("Philippines · Food", "Which Filipino dish is meat stewed in vinegar, soy sauce and garlic?", "Adobo", "Sinigang"),
  b("Philippines · Food", "Which Filipino sour soup is flavoured with tamarind?", "Sinigang", "Kare-kare"),
  b("Philippines · Food", "Which Filipino dessert is a \"mix-mix\" of shaved ice, sweet beans and leche flan?", "Halo-halo", "Turon"),
  b("Philippines · Food", "Which Filipino dish is a whole roasted pig?", "Lechon", "Lumpia"),
  b("Philippines · Food", "The Filipino street food balut is a boiled developing egg of which bird?", "Duck", "Chicken"),
  b("Philippines · Food", "Which purple yam is used in many Filipino desserts?", "Ube", "Cassava"),
  b("Philippines · Food", "Which smelly \"king of fruits\" is famous in Davao City, Philippines?", "Durian", "Jackfruit"),
  // ---- Philippines: culture and pop ----
  b("Philippines · Culture", "Which Filipino folk dance uses two bamboo poles clapped together?", "Tinikling", "Cariñosa"),
  b("Philippines · Culture", "Which formal embroidered shirt is the national dress for Filipino men?", "Barong Tagalog", "Aloha shirt"),
  b("Philippines · Culture", "What is the star-shaped Filipino Christmas lantern called?", "Parol", "Piñata"),
  b("Philippines · Culture", "Which Philippine festival in Cebu honours the Santo Niño?", "Sinulog", "Panagbenga"),
  b("Philippines · Culture", "Which Filipino gesture shows respect by touching an elder's hand to your forehead?", "Mano", "Wai"),
  b("Philippines · Culture", "Which colourful extended jeep is a classic Philippine ride?", "Jeepney", "Tuk-tuk"),
  b("Philippines · Culture", "What is the national sport of the Philippines?", "Arnis", "Sipa"),
  b("Philippines · Pop", "Which Filipino boxer won world titles in eight weight divisions?", "Manny Pacquiao", "Nonito Donaire"),
  b("Philippines · Pop", "In which sport did Hidilyn Diaz win the Philippines' first Olympic gold?", "Weightlifting", "Boxing"),
  b("Philippines · Pop", "Which Filipina won Miss Universe in 2015?", "Pia Wurtzbach", "Catriona Gray"),
  b("Philippines · Pop", "What kind of animal is Jollibee, the Philippine fast-food mascot?", "A bee", "Tutubi"),
  b("Philippines · Pop", "What is the Philippines' currency?", "Peso", "Ringgit"),
];

export const NUMBER = [
  // ---- Japan ----
  n("Japan · Places", "How tall is Mount Fuji?", 3776, [2776, 3000, 4500], "m"),
  n("Japan · Places", "How many prefectures does Japan have?", 47, [37, 43, 50]),
  n("Japan · Places", "How many main islands does Japan have?", 4, [2, 5, 9]),
  n("Japan · Places", "How tall is the Tokyo Skytree?", 634, [333, 450, 828], "m"),
  n("Japan · History", "In what year were the first Olympics held in Tokyo?", 1964, [1952, 1972, 1988]),
  n("Japan · History", "In what year was the atomic bomb dropped on Hiroshima?", 1945, [1937, 1950, 1960]),
  n("Japan · History", "In what year did the Meiji Restoration begin?", 1868, [1850, 1889, 1912]),
  n("Japan · History", "About how many years did Japan's Edo period last (1603 to 1868)?", 265, [150, 200, 300]),
  n("Japan · History", "In what year were the Tokyo 2020 Olympics actually held?", 2021, [2017, 2020, 2024]),
  n("Japan · Culture", "How many basic characters are in the hiragana chart?", 46, [36, 50, 71]),
  n("Japan · Culture", "How many syllables does a Japanese haiku have in total (5-7-5)?", 17, [10, 15, 21]),
  n("Japan · Culture", "How many strings does a Japanese shamisen have?", 3, [2, 5, 7]),
  n("Japan · Culture", "How many strings does a Japanese koto traditionally have?", 13, [7, 10, 21]),
  n("Japan · Culture", "How many petals does a Japanese cherry blossom (sakura) have?", 5, [3, 6, 8]),
  n("Japan · Culture", "How many characters are in the official jōyō kanji list?", 2136, [1006, 1945, 3000]),
  n("Japan · Culture", "How many paper cranes are in the Japanese legend of senbazuru?", 1000, [100, 500, 10000]),
  n("Japan · Pop", "How many Pokémon were in the original Pokémon Red and Green?", 151, [100, 135, 251]),
  // ---- Philippines ----
  n("Philippines · Places", "How many islands does the Philippines have?", 7641, [7107, 7000, 8000]),
  n("Philippines · Places", "How many regions does the Philippines have?", 17, [12, 20, 25]),
  n("Philippines · Places", "How tall is Mount Apo, the highest peak in the Philippines?", 2954, [2200, 3300, 3800], "m"),
  n("Philippines · History", "In what year did Magellan reach the Philippines?", 1521, [1492, 1565, 1600]),
  n("Philippines · History", "In what year did the Philippines declare independence from Spain?", 1898, [1872, 1946, 1935]),
  n("Philippines · History", "In what year was José Rizal born?", 1861, [1846, 1870, 1881]),
  n("Philippines · History", "In what year was José Rizal executed?", 1896, [1886, 1898, 1910]),
  n("Philippines · History", "About how many years did Spain rule the Philippines?", 333, [200, 250, 400]),
  n("Philippines · History", "In what year did Japan invade the Philippines in World War II?", 1941, [1935, 1943, 1945]),
  n("Philippines · History", "In what year did the Philippines become independent from the United States?", 1946, [1935, 1941, 1965]),
  n("Philippines · History", "In what year was the EDSA People Power Revolution?", 1986, [1972, 1981, 1992]),
  n("Philippines · History", "In what year did the Philippines' Mount Pinatubo erupt?", 1991, [1975, 1985, 1999]),
  n("Philippines · Culture", "How many stars are on the Philippine flag?", 3, [2, 5, 9]),
  n("Philippines · Culture", "How many rays does the sun on the Philippine flag have?", 8, [5, 9, 16]),
  n("Philippines · Culture", "How many letters are in the modern Filipino alphabet?", 28, [26, 20, 32]),
  n("Philippines · Culture", "How many characters does the Filipino Baybayin script have?", 17, [12, 20, 26]),
  n("Philippines · Culture", "How many levels are there in the PAGASA typhoon wind signals?", 5, [3, 6, 9]),
  n("Philippines · Pop", "How many weight divisions did Manny Pacquiao win world titles in?", 8, [4, 6, 11]),
  n("Philippines · Pop", "In what year did Hidilyn Diaz win the first Olympic gold for the Philippines?", 2021, [2012, 2016, 2024]),
];

export const POOL = [...BINARY, ...NUMBER];
