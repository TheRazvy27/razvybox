/**
 * Signal Intruder — 30 Bilingual Locations (EN & RO) with 7–10 unique roles each.
 */

export const SIGNAL_LOCATIONS = [
  {
    id: 'space_station',
    icon: '[*O*]',
    en: {
      name: 'Space Station',
      roles: ['Commander', 'Flight Engineer', 'Astrobiologist', 'Space Tourist', 'Docking Pilot', 'Medical Officer', 'Comms Specialist', 'EVA Technician'],
    },
    ro: {
      name: 'Stație Spațială',
      roles: ['Comandant', 'Inginer de Zbor', 'Astrobiolog', 'Turist Spațial', 'Pilot de Andocare', 'Ofițer Medical', 'Specialist Comunicații', 'Tehnician EVA'],
    },
  },
  {
    id: 'submarine',
    icon: '<===>',
    en: {
      name: 'Submarine',
      roles: ['Captain', 'Sonar Operator', 'Torpedo Officer', 'Nuclear Engineer', 'Navigator', 'Ship Cook', 'Radio Operator', 'Dive Master'],
    },
    ro: {
      name: 'Submarin',
      roles: ['Căpitan', 'Operator Sonar', 'Ofițer Torpile', 'Inginer Nuclear', 'Navigator', 'Bucătar de Bord', 'Operator Radio', 'Maistru Scafandru'],
    },
  },
  {
    id: 'pirate_ship',
    icon: '/|\\~',
    en: {
      name: 'Pirate Ship',
      roles: ['Pirate Captain', 'First Mate', 'Cannoneer', 'Lookout', 'Quartermaster', 'Prisoner', 'Ship Carpenter', 'Cabin Boy'],
    },
    ro: {
      name: 'Corabie de Pirați',
      roles: ['Căpitan Pirat', 'Secund', 'Tunar', 'Santinelă Catarg', 'Intendent', 'Prizonier', 'Dulgher de Bord', 'Mus'],
    },
  },
  {
    id: 'hospital',
    icon: '[ + ]',
    en: {
      name: 'Hospital',
      roles: ['Chief Surgeon', 'ER Nurse', 'Anesthesiologist', 'Patient', 'Pharmacist', 'Radiologist', 'Paramedic', 'Hospital Director'],
    },
    ro: {
      name: 'Spital',
      roles: ['Chirurg Șef', 'Asistentă UPU', 'Anestezist', 'Pacient', 'Farmacist', 'Radiolog', 'Paramedic', 'Director de Spital'],
    },
  },
  {
    id: 'bank',
    icon: '[$_$]',
    en: {
      name: 'Bank',
      roles: ['Branch Manager', 'Teller', 'Armored Guard', 'Loan Officer', 'Vault Technician', 'VIP Client', 'Auditor', 'Financial Advisor'],
    },
    ro: {
      name: 'Bancă',
      roles: ['Director de Sucursală', 'Casier', 'Paznic Blindat', 'Ofițer Credite', 'Tehnician Seif', 'Client VIP', 'Auditor', 'Consultant Financiar'],
    },
  },
  {
    id: 'casino',
    icon: '[A♠♦]',
    en: {
      name: 'Casino',
      roles: ['Pit Boss', 'Blackjack Dealer', 'High Roller', 'Security Bouncer', 'Cocktail Server', 'Slot Technician', 'Card Counter', 'Cashier'],
    },
    ro: {
      name: 'Cazinou',
      roles: ['Șef de Sală', 'Crupier Blackjack', 'Jucător VIP', 'Agent de Pază', 'Ospătar', 'Tehnician Aparate', 'Numărător de Cărți', 'Casier'],
    },
  },
  {
    id: 'movie_studio',
    icon: '[REC]',
    en: {
      name: 'Movie Studio',
      roles: ['Film Director', 'Lead Actor', 'Stunt Double', 'Camera Operator', 'Makeup Artist', 'Sound Engineer', 'Screenwriter', 'Boom Mic Operator'],
    },
    ro: {
      name: 'Studiou de Film',
      roles: ['Regizor', 'Actor Principal', 'Cascador', 'Operator Cameră', 'Make-up Artist', 'Inginer de Sunet', 'Scenarist', 'Operator Microfon'],
    },
  },
  {
    id: 'embassy',
    icon: '[EMB]',
    en: {
      name: 'Embassy',
      roles: ['Ambassador', 'Visa Officer', 'Diplomatic Attaché', 'Security Marine', 'Translator', 'Passport Applicant', 'Cultural Envoy', 'Press Secretary'],
    },
    ro: {
      name: 'Ambasadă',
      roles: ['Ambasador', 'Ofițer Vize', 'Atașat Diplomatic', 'Paznic Diplomatic', 'Translator', 'Solicitant Pașaport', 'Atașat Cultural', 'Purtător de Cuvânt'],
    },
  },
  {
    id: 'circus',
    icon: '/*\\^',
    en: {
      name: 'Circus',
      roles: ['Ringmaster', 'Trapeze Artist', 'Clown', 'Lion Tamer', 'Fire Breather', 'Juggler', 'Magician', 'Ticket Seller'],
    },
    ro: {
      name: 'Circ',
      roles: ['Maestru de Ceremonii', 'Acrobat Trapez', 'Clovn', 'Dresor de Lei', 'Înghițitor de Foc', 'Jongler', 'Magician', 'Vânzător de Bilete'],
    },
  },
  {
    id: 'polar_station',
    icon: '*ICE*',
    en: {
      name: 'Polar Station',
      roles: ['Expedition Leader', 'Glaciologist', 'Meteorologist', 'Radio Operator', 'Dog Sled Driver', 'Ice Core Driller', 'Medic', 'Supply Pilot'],
    },
    ro: {
      name: 'Stație Polară',
      roles: ['Șef de Expediție', 'Glaciolog', 'Meteorolog', 'Operator Radio', 'Conductor Sanie', 'Forator Gheață', 'Medic', 'Pilot Aprovizionare'],
    },
  },
  {
    id: 'airplane',
    icon: '-=^=-',
    en: {
      name: 'Airplane',
      roles: ['Captain', 'Co-Pilot', 'Flight Attendant', 'First Class Passenger', 'Air Marshal', 'Economy Passenger', 'Nervous Flyer', 'Mechanic'],
    },
    ro: {
      name: 'Avion',
      roles: ['Comandant Zbor', 'Copilot', 'Însoțitor de Zbor', 'Pasager Clasa I', 'Agent Securitate Aeriană', 'Pasager Economic', 'Pasager Temător', 'Mecanic de Bord'],
    },
  },
  {
    id: 'cruise_ship',
    icon: '~HMS~',
    en: {
      name: 'Cruise Ship',
      roles: ['Ship Captain', 'Cruise Director', 'Deck Bartender', 'Honeymooner', 'Buffet Chef', 'Lounge Singer', 'Lifeguard', 'Chief Purser'],
    },
    ro: {
      name: 'Navă de Croazieră',
      roles: ['Căpitan de Navă', 'Director Croazieră', 'Barman Punte', 'Turist în Luna de Miere', 'Șef Bucătar Bufet', 'Cântăreț Lounge', 'Salvamar', 'Comisar de Bord'],
    },
  },
  {
    id: 'medieval_castle',
    icon: '[III]',
    en: {
      name: 'Medieval Castle',
      roles: ['King', 'Court Jester', 'Royal Knight', 'Blacksmith', 'Alchemist', 'Dungeon Guard', 'Squire', 'Royal Bard'],
    },
    ro: {
      name: 'Castel Medieval',
      roles: ['Rege', 'Bufonul Curții', 'Cavaler Regal', 'Fierar', 'Alchimist', 'Gardian Temniță', 'Scutier', 'Trubadur'],
    },
  },
  {
    id: 'university',
    icon: '[EDU]',
    en: {
      name: 'University',
      roles: ['Dean', 'Professor', 'PhD Researcher', 'Freshman Student', 'Librarian', 'Lab Assistant', 'Campus Guard', 'Exchange Student'],
    },
    ro: {
      name: 'Universitate',
      roles: ['Decan', 'Profesor', 'Cercetător Doctorand', 'Student Anul I', 'Bibliotecar', 'Asistent Laborator', 'Paznic Campus', 'Student Erasmus'],
    },
  },
  {
    id: 'supermarket',
    icon: '[CRT]',
    en: {
      name: 'Supermarket',
      roles: ['Store Manager', 'Cashier', 'Butcher', 'Baker', 'Stock Clerk', 'Bargain Shopper', 'Security Guard', 'Delivery Driver'],
    },
    ro: {
      name: 'Supermarket',
      roles: ['Manager Magazin', 'Casier', 'Măcelar', 'Brutar', 'Lucrător Comercial', 'Cumpărător Grăbit', 'Agent de Pază', 'Șofer Livrări'],
    },
  },
  {
    id: 'passenger_train',
    icon: '[===]',
    en: {
      name: 'Passenger Train',
      roles: ['Conductor', 'Locomotive Driver', 'Ticket Inspector', 'Dining Car Waiter', 'Sleeper Passenger', 'Backpack Traveler', 'Porter', 'Commuter'],
    },
    ro: {
      name: 'Tren de Pasageri',
      roles: ['Șef de Tren', 'Mecanic Locomotivă', 'Controlor Bilete', 'Ospătar Vagon Restaurant', 'Pasager Cușetă', 'Călător cu Rucsac', 'Hamal', 'Navetist'],
    },
  },
  {
    id: 'beach',
    icon: '~SUN~',
    en: {
      name: 'Beach',
      roles: ['Lifeguard', 'Surfer', 'Ice Cream Vendor', 'Sunbather', 'Scuba Instructor', 'Volleyball Player', 'Beach Photographer', 'Parasail Captain'],
    },
    ro: {
      name: 'Plajă',
      roles: ['Salvamar', 'Surfer', 'Vânzător Înghețată', 'Turist la Plajă', 'Instructor Scufundări', 'Jucător de Volei', 'Fotograf de Plajă', 'Căpitan Parasailing'],
    },
  },
  {
    id: 'theater',
    icon: '(:D:)',
    en: {
      name: 'Theater',
      roles: ['Stage Director', 'Lead Actress', 'Prompter', 'Costume Designer', 'Stagehand', 'Opera Critic', 'Usher', 'Orchestra Conductor'],
    },
    ro: {
      name: 'Teatru',
      roles: ['Regizor de Scenă', 'Actriță Principală', 'Sufleur', 'Designer Costume', 'Mașinist', 'Critic de Teatru', 'Plasator', 'Dirijor Orchestră'],
    },
  },
  {
    id: 'police_station',
    icon: '[911]',
    en: {
      name: 'Police Station',
      roles: ['Police Chief', 'Detective', 'Forensic Specialist', 'Patrol Officer', '911 Dispatcher', 'Defense Lawyer', 'Suspect', 'Records Clerk'],
    },
    ro: {
      name: 'Secție de Poliție',
      roles: ['Șef de Poliție', 'Detectiv', 'Criminalist', 'Agent de Patrula', 'Dispecer 112', 'Avocat Apărare', 'Suspect', 'Grefier Arhivă'],
    },
  },
  {
    id: 'restaurant',
    icon: '[*Y*]',
    en: {
      name: 'Restaurant',
      roles: ['Head Chef', 'Sous Chef', 'Maître d’', 'Sommelier', 'Waiter', 'Food Critic', 'Dishwasher', 'VIP Diner'],
    },
    ro: {
      name: 'Restaurant',
      roles: ['Bucătar Șef', 'Sous-Chef', 'Șef de Sală', 'Somelier', 'Ospătar', 'Critic Culinar', 'Spălător Vase', 'Client VIP'],
    },
  },
  {
    id: 'hotel',
    icon: '[HTL]',
    en: {
      name: 'Hotel',
      roles: ['Concierge', 'Receptionist', 'Bellhop', 'Housekeeper', 'Valet', 'Business Traveler', 'Hotel Manager', 'Room Service Server'],
    },
    ro: {
      name: 'Hotel',
      roles: ['Concierge', 'Recepționer', 'Curier Bagaje', 'Cameristă', 'Valet Auto', 'Om de Afaceri', 'Manager Hotel', 'Ospătar Room Service'],
    },
  },
  {
    id: 'cathedral',
    icon: '/+\\',
    en: {
      name: 'Cathedral',
      roles: ['Archbishop', 'Organist', 'Choir Singer', 'Bell Ringer', 'Tour Guide', 'Pilgrim', 'Confessor', 'Restorer'],
    },
    ro: {
      name: 'Catedrală',
      roles: ['Arhiepiscop', 'Organist', 'Cântăreț în Cor', 'Clopotar', 'Ghid Turistic', 'Pelerin', 'Duhovnic', 'Restaurator'],
    },
  },
  {
    id: 'amusement_park',
    icon: '(O_O)',
    en: {
      name: 'Amusement Park',
      roles: ['Ride Operator', 'Mascot', 'Cotton Candy Vendor', 'Thrill Seeker', 'Safety Inspector', 'Carny Game Host', 'First Aid Medic', 'Park Photographer'],
    },
    ro: {
      name: 'Parc de Distracții',
      roles: ['Operator Rollercoaster', 'Mascotă', 'Vânzător Vată de Zahăr', 'Aventurier', 'Inspector Siguranță', 'Animator Jocuri', 'Medic Prim Ajutor', 'Fotograf Parc'],
    },
  },
  {
    id: 'military_base',
    icon: '[MIL]',
    en: {
      name: 'Military Base',
      roles: ['General', 'Drill Sergeant', 'Sniper', 'Tank Mechanic', 'Radar Officer', 'Supply Quartermaster', 'New Recruit', 'Base Medic'],
    },
    ro: {
      name: 'Bază Militară',
      roles: ['General', 'Sergent Instructor', 'Lunetist', 'Mecanic Tancuri', 'Ofițer Radar', 'Ofițer Logistică', 'Recrut', 'Medic Militar'],
    },
  },
  {
    id: 'art_museum',
    icon: '[ART]',
    en: {
      name: 'Art Museum',
      roles: ['Curator', 'Art Restorer', 'Security Guard', 'Art Collector', 'Art Student', 'Tour Guide', 'Appraiser', 'Photographer'],
    },
    ro: {
      name: 'Muzeu de Artă',
      roles: ['Curator', 'Restaurator Artă', 'Paznic Muzeu', 'Colecționar de Artă', 'Student la Arte', 'Ghid Muzeu', 'Evaluator', 'Fotograf'],
    },
  },
  {
    id: 'ski_resort',
    icon: '/\\/\\',
    en: {
      name: 'Ski Resort',
      roles: ['Ski Instructor', 'Lift Operator', 'Ski Patrol', 'Snowboarder', 'Chalet Chef', 'Equipment Renter', 'Apres-Ski DJ', 'Tourist'],
    },
    ro: {
      name: 'Stațiune de Schi',
      roles: ['Instructor de Schi', 'Operator Telescaun', 'Salvamont', 'Snowboarder', 'Bucătar Cabană', 'Închirieri Echipament', 'DJ Après-Ski', 'Turist'],
    },
  },
  {
    id: 'vineyard',
    icon: '{oVo}',
    en: {
      name: 'Vineyard',
      roles: ['Winemaker', 'Sommelier', 'Grape Harvester', 'Cellar Master', 'Wine Tourist', 'Botanist', 'Barrel Cooper', 'Export Buyer'],
    },
    ro: {
      name: 'Podgorie',
      roles: ['Vinificator', 'Somelier', 'Culegător de Struguri', 'Maestru Pivnicer', 'Turist Degustare', 'Botanist', 'Dogar', 'Cumpărător Export'],
    },
  },
  {
    id: 'jazz_club',
    icon: '[♪♫♪]',
    en: {
      name: 'Jazz Club',
      roles: ['Saxophonist', 'Pianist', 'Jazz Singer', 'Bartender', 'Club Owner', 'Bouncer', 'Music Producer', 'Regular Patron'],
    },
    ro: {
      name: 'Club de Jazz',
      roles: ['Saxofonist', 'Pianist', 'Solist Jazz', 'Barman', 'Patron Club', 'Bodyguard', 'Producător Muzical', 'Client Fidel'],
    },
  },
  {
    id: 'underground_bunker',
    icon: '[BNK]',
    en: {
      name: 'Underground Bunker',
      roles: ['Bunker Overseer', 'Hydroponics Farmer', 'Air Filter Tech', 'Doctor', 'Radio Listener', 'Quartermaster', 'Tunnel Scout', 'Archivist'],
    },
    ro: {
      name: 'Buncăr Subteran',
      roles: ['Supraveghetor Buncăr', 'Fermier Hidroponic', 'Tehnician Filtre Aer', 'Doctor', 'Operator Radio', 'Intendent', 'Cercetaș Tuneluri', 'Arhivist'],
    },
  },
  {
    id: 'tv_news_studio',
    icon: '[ON~]',
    en: {
      name: 'TV News Studio',
      roles: ['News Anchor', 'Weather Forecaster', 'Teleprompter Tech', 'Executive Producer', 'Field Reporter', 'Political Guest', 'Camera Operator', 'Makeup Artist'],
    },
    ro: {
      name: 'Studiou de Știri TV',
      roles: ['Prezentator Știri', 'Prezentator Meteo', 'Operator Teleprompter', 'Producător Executiv', 'Reporter de Teren', 'Invitat Politic', 'Cameraman', 'Make-up Artist'],
    },
  },
];

export function getSignalLocationById(id) {
  return SIGNAL_LOCATIONS.find((l) => l.id === id) || SIGNAL_LOCATIONS[0];
}
