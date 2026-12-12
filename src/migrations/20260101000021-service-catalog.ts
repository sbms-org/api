import { MigrationInterface, QueryRunner } from 'typeorm';
import { v5 as uuidv5 } from 'uuid';

/**
 * Migration 0021 — bilingual service catalog
 *
 * Adds a curated `service_types` table so providers choose a category and a
 * predefined service (English + Amharic name and description) instead of
 * typing their own title and description for the same work.
 *
 * Existing provider services are preserved. `services.service_type_id` is
 * nullable and is backfilled only when an old title exactly matches a catalog
 * service. Prices become optional (NULL means the provider did not set one).
 */

type CategorySeed = {
  id: string;
  slug: string;
  nameEn: string;
  nameAm: string;
  sort: number;
  active: boolean;
};

type ServiceSeed = readonly [
  slug: string,
  nameEn: string,
  nameAm: string,
  descriptionEn: string,
  descriptionAm: string,
];

export class ServiceCatalog20260101000021 implements MigrationInterface {
  public name = 'ServiceCatalog20260101000021';

  private static readonly NAMESPACE = '6f1d3e4b-2c5a-4f9e-8b7d-1a2b3c4d5e6f';

  private static readonly CATEGORIES: CategorySeed[] = [
    {
      id: '00000003-0000-4000-a000-000000000001',
      slug: 'home-services',
      nameEn: 'Home Services',
      nameAm: 'የቤት አገልግሎቶች',
      sort: 10,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000006',
      slug: 'cleaning-domestic',
      nameEn: 'Cleaning & Domestic Help',
      nameAm: 'የጽዳትና የቤት ውስጥ እርዳታ',
      sort: 20,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000003',
      slug: 'technical-services',
      nameEn: 'Technical & Electrical Services',
      nameAm: 'ቴክኒክና ኤሌክትሪክ አገልግሎቶች',
      sort: 30,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000007',
      slug: 'appliance-electronics',
      nameEn: 'Appliance & Electronics Repair',
      nameAm: 'የመሣሪያና ኤሌክትሮኒክስ ጥገና',
      sort: 40,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000008',
      slug: 'satellite-internet',
      nameEn: 'Dish, Satellite & Internet',
      nameAm: 'ዲሽ፣ ሳተላይትና ኢንተርኔት',
      sort: 50,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000009',
      slug: 'photography-video',
      nameEn: 'Photography & Videography',
      nameAm: 'ፎቶግራፍና ቪዲዮ',
      sort: 60,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000002',
      slug: 'personal-care',
      nameEn: 'Personal Care & Beauty',
      nameAm: 'የግል እንክብካቤና ውበት',
      sort: 70,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000010',
      slug: 'events-catering',
      nameEn: 'Events & Catering',
      nameAm: 'የዝግጅትና የምግብ አገልግሎት',
      sort: 80,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000004',
      slug: 'professional-services',
      nameEn: 'Professional & Digital Services',
      nameAm: 'ሙያዊና ዲጂታል አገልግሎቶች',
      sort: 90,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000012',
      slug: 'tutoring-languages',
      nameEn: 'Tutoring & Languages',
      nameAm: 'የትምህርት እርዳታና ቋንቋ',
      sort: 100,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000013',
      slug: 'tailoring-textile',
      nameEn: 'Tailoring & Textiles',
      nameAm: 'የልብስ ስፌትና ጨርቃጨርቅ',
      sort: 110,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000014',
      slug: 'auto-moto',
      nameEn: 'Auto & Motorcycle Services',
      nameAm: 'የመኪናና ሞተርሳይክል አገልግሎት',
      sort: 120,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000015',
      slug: 'gardening-outdoor',
      nameEn: 'Gardening & Outdoor Work',
      nameAm: 'የአትክልትና የውጭ ሥራ',
      sort: 130,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000016',
      slug: 'security-caretaking',
      nameEn: 'Security & Caretaking',
      nameAm: 'የደኅንነትና የቤት ጠባቂ',
      sort: 140,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000017',
      slug: 'health-wellness',
      nameEn: 'Health & Wellness',
      nameAm: 'ጤናና ደህንነት',
      sort: 150,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000011',
      slug: 'transport-delivery',
      nameEn: 'Transport & Delivery',
      nameAm: 'ትራንስፖርትና ዴሊቨሪ',
      sort: 160,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000018',
      slug: 'daily-labor',
      nameEn: 'Daily Labor & Moving',
      nameAm: 'የዕለት ሠራተኛና የሸቀጥ ዝውውር',
      sort: 170,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000019',
      slug: 'freelance-errands',
      nameEn: 'Freelance & Errands',
      nameAm: 'ፍሪላንስና የዕለት ተዕለት ሥራ',
      sort: 180,
      active: true,
    },
    {
      id: '00000003-0000-4000-a000-000000000005',
      slug: 'uncategorized',
      nameEn: 'Uncategorized',
      nameAm: 'ያልተመደበ',
      sort: 999,
      active: false,
    },
  ];

  private static readonly SERVICE_TYPES: Record<string, ServiceSeed[]> = {
    'home-services': [
      [
        'handyman',
        'Handyman',
        'አጠቃላይ የቤት ጥገና ሠራተኛ',
        'Small repairs, mounting, and general home fixes.',
        'ትናንሽ ጥገናዎች፣ መስቀልና አጠቃላይ የቤት ማስተካከያ።',
      ],
      [
        'furniture-assembly',
        'Furniture assembly',
        'የቤት ዕቃ ግጭት',
        'Assemble and install beds, wardrobes, shelves, and office furniture.',
        'አልጋ፣ ቁምሳጥን፣ መደርደሪያና የቢሮ ዕቃዎችን መገጣጠምና መትከል።',
      ],
      [
        'house-moving',
        'House moving & packing',
        'የቤት ዝውውርና ማሸግ',
        'Pack, load, move, and unpack household items safely.',
        'የቤት ዕቃዎችን በጥንቃቄ መሸጥ፣ መጫን፣ ማዛወርና መፍታት።',
      ],
      [
        'pest-control',
        'Pest control',
        'የተባይ መወገድ',
        'Treat homes and offices for insects, rodents, and other pests.',
        'ቤቶችንና ቢሮዎችን ከነፍሳት፣ ከአይጥና ከሌሎች ተባዮች ማጽዳት።',
      ],
      [
        'locksmith',
        'Locksmith',
        'ቁልፍ ሠራተኛ',
        'Open, replace, and install door and cabinet locks.',
        'የበርና የቁምሳጥን ቁልፎችን መክፈት፣ መቀየርና መትከል።',
      ],
      [
        'tiling-flooring',
        'Tiling & flooring',
        'የንጣፍና የመሬት ሥራ',
        'Install and repair floor tiles, slabs, and other floor finishes.',
        'የመሬት ንጣፎችንና ሌሎች የመሬት ሽፋኖችን መግጠምና ጥገና ማድረግ።',
      ],
    ],

    'cleaning-domestic': [
      [
        'home-cleaning',
        'Home cleaning',
        'የቤት ጽዳት',
        'Routine cleaning of rooms, kitchens, and bathrooms.',
        'ክፍሎችን፣ ኩሽናንና መታጠቢያ ቤቶችን በመደበኛ ሁኔታ ማጽዳት።',
      ],
      [
        'deep-cleaning',
        'Deep cleaning',
        'ጥልቅ ጽዳት',
        'Detailed cleaning for move-in, move-out, or seasonal refresh.',
        'ለመግቢያ፣ ለመውጫ ወይም ለወቅታዊ እድሳት የሚደረግ ጥልቅ ጽዳት።',
      ],
      [
        'laundry-ironing',
        'Laundry & ironing',
        'የልብስ ማጠብና ማብረት',
        'Wash, dry, fold, and iron clothes at home.',
        'ልብሶችን በቤት ውስጥ ማጠብ፣ ማድረቅ፣ ማጠፍና ማብረት።',
      ],
      [
        'home-cooking',
        'Home cooking',
        'የቤት ምግብ ዝግጅት',
        'Prepare daily or weekly meals in your kitchen.',
        'በየቀኑ ወይም በሳምንቱ የሚፈለጉ ምግቦችን በቤትዎ ኩሽና ማዘጋጀት።',
      ],
      [
        'babysitting',
        'Babysitting & childcare',
        'የልጅ እንክብካቤ',
        'Care for children at home with feeding, play, and routines.',
        'ልጆችን በቤት ውስጥ መመገብ፣ ማጫወትና የዕለት ተዕለት ልማዳቸውን መከታተል።',
      ],
      [
        'elderly-care',
        'Elderly care',
        'የአዛውንት እንክብካቤ',
        'Companionship and daily support for older family members.',
        'ለአዛውንት የቤተሰብ አባላት አብሮነትና የዕለት ተዕለት ድጋፍ።',
      ],
    ],

    'technical-services': [
      [
        'electrician',
        'Electrician',
        'ኤሌክትሪሺያን',
        'Diagnose and repair electrical faults and fixtures.',
        'የኤሌክትሪክ ብልሽቶችንና መሣሪያዎችን መመርመርና ጥገና ማድረግ።',
      ],
      [
        'electrical-wiring',
        'Electrical wiring',
        'የኤሌክትሪክ ሽቦ ዝርጋታ',
        'New wiring, rewiring, sockets, and lighting installation.',
        'አዲስ ሽቦ ዝርጋታ፣ ድጋሚ ዝርጋታ፣ ሶኬትና መብራት መትከል።',
      ],
      [
        'solar-installation',
        'Solar installation',
        'የሶላር ግጭት',
        'Install and maintain solar panels, controllers, and batteries.',
        'የሶላር ፓነሎችን፣ ተቆጣጣሪዎችንና ባትሪዎችን መትከልና ጥገና ማድረግ።',
      ],
      [
        'generator-repair',
        'Generator repair',
        'የጄነሬተር ጥገና',
        'Service, repair, and install backup generators.',
        'የመጠባበቂያ ጄነሬተሮችን ማገልገል፣ ጥገና ማድረግና መትከል።',
      ],
      [
        'plumbing',
        'Plumbing',
        'የቧንቧ ሥራ',
        'Fix leaks, blockages, taps, toilets, and water lines.',
        'የውሃ መፍሰስ፣ መዘጋት፣ ቧንቧ፣ ሽንት ቤትና የውሃ መስመሮችን ማስተካከል።',
      ],
      [
        'ac-refrigeration',
        'AC & refrigeration',
        'የአየር ማቀዝቀዣና ፍሪጅ ጥገና',
        'Install and repair air conditioners, fridges, and freezers.',
        'አየር ማቀዝቀዣዎችን፣ ፍሪጆችንና ማቀዝቀዣ መሣሪያዎችን መትከልና ጥገና ማድረግ።',
      ],
      [
        'welding-metalwork',
        'Welding & metalwork',
        'የብረት ሥራና ብየዳ',
        'Gates, grills, frames, and custom metal repairs.',
        'በር፣ የብረት መስኮት፣ ፍሬምና ልዩ የብረት ጥገናዎች።',
      ],
      [
        'cctv-installation',
        'CCTV & alarm installation',
        'የካሜራና ማንቂያ ግጭት',
        'Install cameras, alarms, and access-control systems.',
        'ካሜራዎችን፣ ማንቂያዎችንና የመግቢያ መቆጣጠሪያ ሥርዓቶችን መትከል።',
      ],
    ],

    'appliance-electronics': [
      [
        'washing-machine-repair',
        'Washing machine repair',
        'የልብስ ማጠቢያ ጥገና',
        'Repair top-load and front-load washing machines.',
        'የላይኛውና የፊትኛው በር የልብስ ማጠቢያ መሣሪያዎችን ጥገና ማድረግ።',
      ],
      [
        'refrigerator-repair',
        'Refrigerator repair',
        'የፍሪጅ ጥገና',
        'Fix cooling, leakage, and electrical problems in fridges.',
        'የፍሪጅ ማቀዝቀዝ፣ መፍሰስና የኤሌክትሪክ ችግሮችን ማስተካከል።',
      ],
      [
        'stove-oven-repair',
        'Stove & oven repair',
        'የምግብ ማብሰያ ጥገና',
        'Repair gas and electric stoves, ovens, and cookers.',
        'የጋዝና የኤሌክትሪክ ምግብ ማብሰያዎችንና ኦቨኖችን ጥገና ማድረግ።',
      ],
      [
        'tv-repair',
        'TV repair',
        'የቴሌቪዥን ጥገና',
        'Fix screen, sound, and power issues on TVs.',
        'የቴሌቪዥን ስክሪን፣ ድምፅና የኃይል ችግሮችን ማስተካከል።',
      ],
      [
        'phone-tablet-repair',
        'Phone & tablet repair',
        'የስልክና ታብሌት ጥገና',
        'Screen replacement, battery, charging, and software fixes.',
        'ስክሪን መቀየር፣ ባትሪ፣ ቻርጅና የሶፍትዌር ጥገና።',
      ],
      [
        'laptop-computer-repair',
        'Laptop & computer repair',
        'የላፕቶፕና ኮምፒውተር ጥገና',
        'Hardware repair, upgrades, virus removal, and setup.',
        'የሃርድዌር ጥገና፣ ማሻሻያ፣ ቫይረስ ማስወገድና ማዋቀር።',
      ],
    ],

    'satellite-internet': [
      [
        'dish-installation',
        'Satellite dish installation',
        'የዲሽ ግጭት',
        'Install satellite dishes and receivers for TV or internet.',
        'ለቴሌቪዥን ወይም ለኢንተርኔት የሳተላይት ዲሽና ተቀባይ መትከል።',
      ],
      [
        'dish-alignment-repair',
        'Dish alignment & repair',
        'የዲሽ ማስተካከያና ጥገና',
        'Restore signal by aligning and repairing dish systems.',
        'የዲሽ ሥርዓትን በማስተካከልና በጥገና ምልክቱን መመለስ።',
      ],
      [
        'decoder-setup',
        'Decoder setup',
        'የዲኮደር ማዋቀር',
        'Set up and troubleshoot satellite TV decoders.',
        'የሳተላይት ቴሌቪዥን ዲኮደሮችን ማዋቀርና ችግር መፍታት።',
      ],
      [
        'wifi-network',
        'Wi-Fi & network setup',
        'የዋይፋይና ኔትወርክ ማዋቀር',
        'Install routers, extenders, and home or office networks.',
        'ራውተሮችን፣ ማራዘሚያዎችንና የቤት ወይም የቢሮ ኔትወርክ መትከል።',
      ],
      [
        'internet-cabling',
        'Internet cabling',
        'የኢንተርኔት ኬብል ዝርጋታ',
        'Run and terminate network cables for reliable internet.',
        'አስተማማኝ ኢንተርኔት ለማግኘት የኔትወርክ ኬብሎችን መዘርጋትና ማገናኘት።',
      ],
      [
        'tv-wall-mount',
        'TV wall mounting',
        'ቴሌቪዥን ግድግዳ ላይ መስቀል',
        'Mount TVs safely and hide cables for a clean finish.',
        'ቴሌቪዥኖችን በጥንቃቄ ግድግዳ ላይ መስቀልና ኬብሎችን መደበቅ።',
      ],
    ],

    'photography-video': [
      [
        'event-photography',
        'Event photography',
        'የዝግጅት ፎቶግራፍ',
        'Cover birthdays, graduations, and corporate events.',
        'የልደት፣ የምረቃና የድርጅት ዝግጅቶችን በፎቶ መሸፈን።',
      ],
      [
        'wedding-photography',
        'Wedding photography',
        'የሠርግ ፎቶግራፍ',
        'Full wedding-day photo coverage and albums.',
        'የሠርግ ቀን ሙሉ ፎቶ ሽፋንና አልበም።',
      ],
      [
        'videography',
        'Videography',
        'ቪዲዮግራፊ',
        'Record events, promotions, and documentaries.',
        'ዝግጅቶችን፣ ማስታወቂያዎችንና ዘጋቢ ፊልሞችን መቅረጽ።',
      ],
      [
        'drone-photography',
        'Drone photo & video',
        'ድሮን ፎቶና ቪዲዮ',
        'Aerial photos and video for events and properties.',
        'ለዝግጅቶችና ለንብረቶች የአየር ላይ ፎቶና ቪዲዮ።',
      ],
      [
        'product-photography',
        'Product photography',
        'የምርት ፎቶግራፍ',
        'Clean product photos for shops and online listings.',
        'ለሱቆችና ለመስመር ላይ ሽያጭ ግልጽ የምርት ፎቶዎች።',
      ],
      [
        'photo-video-editing',
        'Photo & video editing',
        'የፎቶና ቪዲዮ ማስተካከል',
        'Retouch photos and edit videos for social media or events.',
        'ፎቶዎችን ማስተካከልና ቪዲዮዎችን ለማኅበራዊ ሚዲያ ወይም ለዝግጅት ማስተካከል።',
      ],
    ],

    'personal-care': [
      [
        'mobile-barber',
        'Mobile barber',
        'ተንቀሳቃሽ ፀጉር ቁረጥ',
        'Haircuts and beard trims at your home or office.',
        'በቤትዎ ወይም በቢሮዎ የፀጉር ቁረጥና የጢም ማስተካከል።',
      ],
      [
        'hairstyling-braids',
        'Hairstyling & braids',
        'የፀጉር ስታይልና ጋለሪ',
        'Braids, twists, and styling for any occasion.',
        'ለማንኛውም ዝግጅት ጋለሪ፣ ፀጉር ሽንጥና ስታይል።',
      ],
      [
        'makeup-artist',
        'Makeup artist',
        'ሜካፕ አርቲስት',
        'Professional makeup for weddings, events, and photoshoots.',
        'ለሠርግ፣ ለዝግጅትና ለፎቶ ቀረጻ ሙያዊ ሜካፕ።',
      ],
      [
        'manicure-pedicure',
        'Manicure & pedicure',
        'የእጅና የእግር ጥፍር እንክብካቤ',
        'Nail care, polish, and hand or foot treatments.',
        'የጥፍር እንክብካቤ፣ ቀለምና የእጅ ወይም የእግር ሕክምና።',
      ],
      [
        'facial-skincare',
        'Facial & skincare',
        'የፊትና የቆዳ እንክብካቤ',
        'Facials, cleansing, and skin care tailored to your skin.',
        'ለቆዳዎ የተመረጠ የፊት ሕክምና፣ ጽዳትና እንክብካቤ።',
      ],
      [
        'massage-therapy',
        'Massage therapy',
        'ማሳጅ ሕክምና',
        'Relaxing and therapeutic massage at home.',
        'በቤት ውስጥ ዘና የሚያደርግና ሕክምናዊ ማሳጅ።',
      ],
    ],

    'events-catering': [
      [
        'catering',
        'Catering',
        'የምግብ አቅርቦት',
        'Cook and serve food for weddings, meetings, and parties.',
        'ለሠርግ፣ ለስብሰባና ለግብዣ ምግብ ማዘጋጀትና ማቅረብ።',
      ],
      [
        'private-chef',
        'Private chef',
        'የግል ሼፍ',
        'A chef prepares restaurant-quality meals in your home.',
        'ሼፍ በቤትዎ ውስጥ እንደ ምግብ ቤት ጥራት ያለው ምግብ ያዘጋጃል።',
      ],
      [
        'event-decoration',
        'Event decoration',
        'የዝግጅት ማስዋብ',
        'Decorate venues for weddings, birthdays, and corporate events.',
        'ለሠርግ፣ ለልደትና ለድርጅት ዝግጅቶች ቦታ ማስዋብ።',
      ],
      [
        'event-planning',
        'Event planning',
        'የዝግጅት አስተባባሪ',
        'Plan and coordinate suppliers, timing, and logistics.',
        'አቅራቢዎችን፣ ጊዜንና ሎጂስቲክስን ማቀድና ማስተባበር።',
      ],
      [
        'dj-sound',
        'DJ & sound system',
        'ዲጄና የድምፅ ሥርዓት',
        'Music, microphones, and sound for events.',
        'ለዝግጅቶች ሙዚቃ፣ ማይክሮፎንና የድምፅ ሥርዓት።',
      ],
      [
        'waiters-serving',
        'Waiters & serving staff',
        'አስተናጋጅ ሠራተኞች',
        'Trained serving staff for events and receptions.',
        'ለዝግጅቶችና ለእንግዳ መቀበያ የሰለጠኑ አስተናጋጅ ሠራተኞች።',
      ],
    ],

    'professional-services': [
      [
        'graphic-design',
        'Graphic design',
        'ግራፊክ ዲዛይን',
        'Logos, flyers, packaging, and brand visuals.',
        'አርማ፣ በራሪ ወረቀት፣ ማሸጊያና የምርት ስም ንድፎች።',
      ],
      [
        'web-development',
        'Website development',
        'ድረ-ገጽ ግንባታ',
        'Business websites, online stores, and landing pages.',
        'የንግድ ድረ-ገጾች፣ የመስመር ላይ ሱቆችና ማረፊያ ገጾች።',
      ],
      [
        'mobile-app-development',
        'Mobile app development',
        'የሞባይል መተግበሪያ ግንባታ',
        'Android and iOS apps for businesses and startups.',
        'ለንግድና ለጀማሪ ድርጅቶች የAndroidና iOS መተግበሪያዎች።',
      ],
      [
        'content-writing-translation',
        'Writing & translation',
        'የጽሑፍና ትርጉም አገልግሎት',
        'Articles, proposals, and English-Amharic translation.',
        'ጽሑፎች፣ ማመልከቻዎችና የእንግሊዝኛ-አማርኛ ትርጉም።',
      ],
      [
        'social-media',
        'Social media management',
        'የማኅበራዊ ሚዲያ አስተዳደር',
        'Content calendars, posts, and community replies.',
        'የይዘት መርሐግብር፣ ልጥፎችና የደንበኞች ምላሽ።',
      ],
      [
        'accounting',
        'Accounting & bookkeeping',
        'የሂሳብ አያያዝ',
        'Bookkeeping, payroll support, and financial reports.',
        'የሂሳብ መዝገብ፣ የደመወዝ ድጋፍና የፋይናንስ ሪፖርቶች።',
      ],
      [
        'tax-consulting',
        'Tax & business consulting',
        'የታክስና የንግድ ምክር',
        'Tax filing, compliance, and small-business advice.',
        'የታክስ ማስገቢያ፣ የሕግ ተገዢነትና የአነስተኛ ንግድ ምክር።',
      ],
      [
        'legal-document',
        'Legal document drafting',
        'የሕግ ሰነድ ዝግጅት',
        'Contracts, agreements, and formal letters.',
        'ውሎች፣ ስምምነቶችና መደበኛ ደብዳቤዎች።',
      ],
      [
        'cv-writing',
        'CV & cover letter',
        'የሲቪና የማመልከቻ ደብዳቤ',
        'Professional CVs, cover letters, and LinkedIn profiles.',
        'ሙያዊ ሲቪ፣ የማመልከቻ ደብዳቤና የLinkedIn መገለጫ።',
      ],
    ],

    'tutoring-languages': [
      [
        'primary-tutoring',
        'Primary school tutoring',
        'የመጀመሪያ ደረጃ ትምህርት እርዳታ',
        'Homework help and lessons for primary students.',
        'ለመጀመሪያ ደረጃ ተማሪዎች የቤት ሥራ እርዳታና ትምህርት።',
      ],
      [
        'highschool-tutoring',
        'High school tutoring',
        'የሁለተኛ ደረጃ ትምህርት እርዳታ',
        'Subject tutoring and exam preparation for grades 9-12.',
        'ለ9-12ኛ ክፍል የትምህርት እርዳታና የፈተና ዝግጅት።',
      ],
      [
        'english-tutoring',
        'English tutoring',
        'የእንግሊዝኛ ትምህርት',
        'Speaking, writing, and exam-focused English lessons.',
        'የንግግር፣ የጽሑፍና የፈተና ትኩረት ያለው የእንግሊዝኛ ትምህርት።',
      ],
      [
        'amharic-tutoring',
        'Amharic tutoring',
        'የአማርኛ ትምህርት',
        'Reading, writing, and conversation in Amharic.',
        'በአማርኛ ማንበብ፣ መጻፍና መነጋገር።',
      ],
      [
        'computer-training',
        'Computer training',
        'የኮምፒውተር ስልጠና',
        'Basic computer skills, Office, and internet training.',
        'መሠረታዊ የኮምፒውተር ክህሎት፣ ኦፊስና ኢንተርኔት ስልጠና።',
      ],
      [
        'quran-tutoring',
        'Quran tutoring',
        'የቁርአን ትምህርት',
        'Quran reading and memorization lessons at home.',
        'የቁርአን ንባብና ትውስታ ትምህርት በቤት ውስጥ።',
      ],
    ],

    'tailoring-textile': [
      [
        'custom-tailoring',
        'Custom tailoring',
        'በልዩ ትዕዛዝ ልብስ ስፌት',
        'Measure, cut, and sew clothes to your design.',
        'በመለካት፣ በመቁረጥና በመስፋት እንደ ንድፍዎ ልብስ መሥራት።',
      ],
      [
        'dress-alteration',
        'Dress alteration',
        'የልብስ ማስተካከል',
        'Resize and repair dresses, suits, and everyday clothes.',
        'ቀሚሶችን፣ ሱፎችንና የዕለት ተዕለት ልብሶችን ማስተካከልና ጥገና ማድረግ።',
      ],
      [
        'traditional-clothing',
        'Traditional clothing',
        'ባህላዊ ልብስ ስፌት',
        'Habesha kemis, netela, and traditional outfits.',
        'የሐበሻ ቀሚስ፣ ነጠላና ባህላዊ ልብሶች።',
      ],
      [
        'uniforms-workwear',
        'Uniforms & workwear',
        'የዩኒፎርም ስፌት',
        'Custom uniforms for teams, schools, and businesses.',
        'ለቡድኖች፣ ለትምህርት ቤቶችና ለንግድ ድርጅቶች ልዩ ዩኒፎርም።',
      ],
      [
        'curtains-upholstery',
        'Curtains & upholstery',
        'የመጋረጃና ሶፋ ሽፋን',
        'Sew curtains, cushion covers, and sofa upholstery.',
        'መጋረጃ፣ የትራስ ሽፋንና የሶፋ ሽፋን መስፋት።',
      ],
      [
        'embroidery-printing',
        'Embroidery & printing',
        'የጥልፍና ህትመት',
        'Logo embroidery, screen printing, and garment branding.',
        'የአርማ ጥልፍ፣ ስክሪን ህትመትና የልብስ ምርት ስም ማሳደግ።',
      ],
    ],

    'auto-moto': [
      [
        'car-wash',
        'Car wash & detailing',
        'የመኪና ማጠብና ጽዳት',
        'Exterior wash, interior cleaning, and detailing.',
        'የመኪና ውጫዊ ማጠብ፣ ውስጣዊ ጽዳትና ዝርዝር እንክብካቤ።',
      ],
      [
        'auto-mechanic',
        'Auto mechanic',
        'የመኪና መካኒክ',
        'Engine, suspension, brake, and general vehicle repair.',
        'የሞተር፣ የስፕሪንግ፣ የብሬክና አጠቃላይ የመኪና ጥገና።',
      ],
      [
        'tire-service',
        'Tire repair & replacement',
        'የጎማ ጥገናና ምትክ',
        'Puncture repair, balancing, and new tires.',
        'የጎማ ቀዳዳ ማስተካከል፣ ማመጣጠንና አዲስ ጎማ መቀየር።',
      ],
      [
        'battery-service',
        'Car battery service',
        'የመኪና ባትሪ አገልግሎት',
        'Test, charge, and replace car batteries.',
        'የመኪና ባትሪ መመርመር፣ መሙላትና መቀየር።',
      ],
      [
        'motorcycle-repair',
        'Motorcycle repair',
        'የሞተርሳይክል ጥገና',
        'Repair and service motorcycles, scooters, and bajaj.',
        'ሞተርሳይክል፣ ስኩተርና ባጃጅ ጥገናና አገልግሎት።',
      ],
      [
        'towing-roadside',
        'Towing & roadside help',
        'የመኪና ማመላለሻና የመንገድ እርዳታ',
        'Towing, jump-starts, and emergency roadside assistance.',
        'መኪና ማመላለስ፣ ባትሪ ማስነሳትና የአደጋ ጊዜ የመንገድ እርዳታ።',
      ],
    ],

    'gardening-outdoor': [
      [
        'gardening-landscaping',
        'Gardening & landscaping',
        'የአትክልትና የመሬት ውበት',
        'Plant, prune, and design healthy gardens and compounds.',
        'ጤናማ የአትክልት ሥፍራና ግቢ መትከል፣ መግረዝና ማስዋብ።',
      ],
      [
        'lawn-mowing',
        'Lawn mowing',
        'የሣር ማጨድ',
        'Regular lawn cutting and edging for homes and offices.',
        'ለቤቶችና ቢሮዎች መደበኛ የሣር ማጨድና ጠርዝ ማስተካከል።',
      ],
      [
        'tree-trimming',
        'Tree trimming',
        'የዛፍ መንቀልና ማስተካከል',
        'Trim and remove trees safely around buildings.',
        'በሕንፃዎች አካባቢ ዛፎችን በጥንቃቄ መግረዝና ማስወገድ።',
      ],
      [
        'irrigation-installation',
        'Irrigation setup',
        'የመስኖ ሥርዓት ግጭት',
        'Install drip and sprinkler systems for gardens.',
        'ለአትክልት ሥፍራ የነጠብጣብና የሚረጭ መስኖ ሥርዓት መትከል።',
      ],
      [
        'fence-installation',
        'Fence installation',
        'የአጥር ግጭት',
        'Install and repair compound fences and gates.',
        'የግቢ አጥርና በር መትከልና ጥገና ማድረግ።',
      ],
      [
        'compound-cleaning',
        'Compound & water tank cleaning',
        'የግቢና የውሃ ታንክ ጽዳት',
        'Clean compounds, drains, and household water tanks.',
        'ግቢ፣ የውሃ መውረጃና የቤት ውሃ ታንክ ማጽዳት።',
      ],
    ],

    'security-caretaking': [
      [
        'security-guard',
        'Security guard',
        'የደኅንነት ጠባቂ',
        'Trained guards for homes, businesses, and events.',
        'ለቤት፣ ለንግድና ለዝግጅት የሰለጠኑ የደኅንነት ጠባቂዎች።',
      ],
      [
        'night-watchman',
        'Night watchman',
        'የሌሊት ጠባቂ',
        'Overnight security checks for properties.',
        'ለንብረቶች የሌሊት የደኅንነት ክትትል።',
      ],
      [
        'caretaker',
        'Caretaker',
        'የቤት ጠባቂ',
        'Look after a home, garden, or property while away.',
        'በሌሉበት ጊዜ ቤት፣ አትክልት ወይም ንብረት መከታተል።',
      ],
      [
        'gatekeeper',
        'Gatekeeper',
        'የበር ጠባቂ',
        'Manage entry, visitors, and deliveries at a gate.',
        'በበር ላይ መግቢያ፣ እንግዶችና ዴሊቨሪዎችን ማስተዳደር።',
      ],
      [
        'event-security',
        'Event security',
        'የዝግጅት ደኅንነት',
        'Crowd control and security for private or public events.',
        'ለግል ወይም ለሕዝብ ዝግጅቶች የሕዝብ ቁጥጥርና ደኅንነት።',
      ],
      [
        'house-sitting',
        'House sitting',
        'የቤት ክትትል',
        'Stay at and care for a home during travel.',
        'በጉዞ ጊዜ ቤት ውስጥ በመቆየት እንክብካቤ ማድረግ።',
      ],
    ],

    'health-wellness': [
      [
        'home-nursing',
        'Home nursing',
        'የቤት ነርስ',
        'Professional nursing care at home for recovery or chronic needs.',
        'ለማገገም ወይም ለረጅም ጊዜ ሕክምና በቤት ውስጥ ሙያዊ የነርስ እንክብካቤ።',
      ],
      [
        'physiotherapy',
        'Physiotherapy',
        'ፊዚዮቴራፒ',
        'Home physiotherapy for mobility and pain recovery.',
        'ለእንቅስቃሴና ለህመም ማገገም በቤት ውስጥ ፊዚዮቴራፒ።',
      ],
      [
        'personal-trainer',
        'Personal trainer',
        'የግል ስፖርት አሰልጣኝ',
        'One-on-one fitness training at home or outdoors.',
        'በቤት ወይም ከቤት ውጭ የግል የአካል ብቃት ስልጠና።',
      ],
      [
        'nutrition-advice',
        'Nutrition advice',
        'የአመጋገብ ምክር',
        'Personal meal plans and nutrition guidance.',
        'የግል የምግብ ዕቅድና የአመጋገብ ምክር።',
      ],
      [
        'counselling',
        'Counselling',
        'የአእምሮ ጤና ምክር',
        'Confidential emotional and mental-health support.',
        'ሚስጥራዊ የስሜትና የአእምሮ ጤና ድጋፍ።',
      ],
      [
        'lab-sample-collection',
        'Lab sample collection',
        'የላብራሪ ናሙና መሰብሰብ',
        'Collect samples at home for laboratory testing.',
        'ለላብራሪ ምርመራ ናሙና በቤት ውስጥ መሰብሰብ።',
      ],
    ],

    'transport-delivery': [
      [
        'local-delivery',
        'Local delivery',
        'የአካባቢ ዴሊቨሪ',
        'Same-day delivery of parcels and small items in the city.',
        'በከተማ ውስጥ ጥቅሎችንና ትናንሽ ዕቃዎችን በዚያው ቀን ማድረስ።',
      ],
      [
        'courier-documents',
        'Courier & documents',
        'የሰነድና ጥቅል ማድረስ',
        'Fast, tracked delivery of documents and packages.',
        'ሰነዶችንና ጥቅሎችን በፍጥነትና በክትትል ማድረስ።',
      ],
      [
        'moving-truck',
        'Moving truck',
        'የዝውውር ጭነት መኪና',
        'Truck and crew for moving furniture and household goods.',
        'የቤት ዕቃና ሸቀጥ ለማዛወር መኪናና ሠራተኞች።',
      ],
      [
        'furniture-delivery',
        'Furniture delivery',
        'የቤት ዕቃ ማድረስ',
        'Pick up and deliver furniture from shops or homes.',
        'የቤት ዕቃዎችን ከሱቅ ወይም ከቤት መውሰድና ማድረስ።',
      ],
      [
        'airport-transfer',
        'Airport transfer',
        'ኤርፖርት ማመላለሻ',
        'Reliable pick-up and drop-off to the airport.',
        'ወደ ኤርፖርትና ከኤርፖርት አስተማማኝ ማመላለሻ።',
      ],
      [
        'driver-for-hire',
        'Driver for hire',
        'በሰዓት የሚከራይ ሹፌር',
        'Experienced drivers for daily trips or special occasions.',
        'ለዕለታዊ ጉዞዎች ወይም ለልዩ ዝግጅቶች ልምድ ያላቸው ሹፌሮች።',
      ],
    ],

    'daily-labor': [
      [
        'loading-unloading',
        'Loading & unloading',
        'የሸቀጥ መጫንና ማውረድ',
        'Strong hands for loading trucks and moving goods.',
        'ጭነት መኪና ለመጫንና ሸቀጥ ለማዛወር ጠንካራ ሠራተኞች።',
      ],
      [
        'construction-helper',
        'Construction helper',
        'የግንባታ ረዳት',
        'Daily labor for construction and renovation sites.',
        'ለግንባታና ለእድሳት ቦታዎች የዕለት ሠራተኛ።',
      ],
      [
        'digging-excavation',
        'Digging & excavation',
        'የመሬት ቁፋሮ',
        'Manual digging for foundations, trenches, and pipes.',
        'ለመሠረት፣ ለቦይና ለቧንቧ በእጅ የሚደረግ የመሬት ቁፋሮ።',
      ],
      [
        'demolition',
        'Demolition',
        'የፍርስራሽ ሥራ',
        'Careful demolition of walls and small structures.',
        'ግድግዳዎችንና ትናንሽ ሕንፃዎችን በጥንቃቄ ማፍረስ።',
      ],
      [
        'concrete-mixing',
        'Concrete mixing',
        'የኮንክሪት ቅልቅል',
        'Mix and pour concrete for small construction jobs.',
        'ለትናንሽ የግንባታ ሥራዎች ኮንክሪት መቀላቀልና መጣል።',
      ],
      [
        'farm-labor',
        'Farm labor',
        'የእርሻ ሠራተኛ',
        'Seasonal help with planting, weeding, and harvesting.',
        'በመዝራት፣ በማረስና በመኸር ወቅት የእርሻ እርዳታ።',
      ],
    ],

    'freelance-errands': [
      [
        'errand-shopping',
        'Errands & shopping',
        'የግዢና የዕለት ተዕለት ሥራ',
        'Shopping, bill payments, and everyday errands.',
        'ግዢ፣ የክፍያ መክፈልና የዕለት ተዕለት ሥራዎች።',
      ],
      [
        'queue-waiting',
        'Queue & appointment help',
        'ወረፋ መጠበቅ',
        'Wait in line or handle appointments on your behalf.',
        'በእርስዎ ፋንታ ወረፋ መጠበቅ ወይም ቀጠሮ ማስተናገድ።',
      ],
      [
        'personal-assistant',
        'Personal assistant',
        'የግል ረዳት',
        'Organize schedules, calls, and personal tasks.',
        'የጊዜ ሰሌዳ፣ ጥሪዎችና የግል ተግባራትን ማደራጀት።',
      ],
      [
        'data-entry',
        'Data entry',
        'የውሂብ ማስገቢያ',
        'Accurate typing and data entry for small projects.',
        'ለትናንሽ ፕሮጀክቶች ትክክለኛ የውሂብ ማስገቢያ።',
      ],
      [
        'virtual-assistant',
        'Virtual assistant',
        'ምናባዊ ረዳት',
        'Remote admin support, email, and scheduling.',
        'ከርቀት የአስተዳደር ድጋፍ፣ ኢሜይልና ቀጠሮ ማስተናገድ።',
      ],
      [
        'ticket-travel-booking',
        'Ticket & travel booking',
        'የቲኬትና የጉዞ ቦታ ማስያዝ',
        'Book tickets, hotels, and travel arrangements.',
        'ቲኬት፣ ሆቴልና የጉዞ ዝግጅቶችን ማስያዝ።',
      ],
    ],
  };

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`service_types\` (
        \`id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`category_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`slug\`           VARCHAR(120) NOT NULL,
        \`name_en\`        VARCHAR(200) NOT NULL,
        \`name_am\`        VARCHAR(200) NOT NULL,
        \`description_en\` TEXT         NOT NULL,
        \`description_am\` TEXT         NOT NULL,
        \`is_active\`      TINYINT(1)   NOT NULL DEFAULT 1,
        \`sort_order\`     INT          NOT NULL DEFAULT 0,
        \`created_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_service_types_category_slug\` (\`category_id\`, \`slug\`),
        KEY \`idx_service_types_category\` (\`category_id\`, \`is_active\`, \`sort_order\`),
        CONSTRAINT \`fk_service_types_category\`
          FOREIGN KEY (\`category_id\`) REFERENCES \`categories\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // TiDB validates all clauses of one ALTER together, so add the column,
    // index, and foreign key in separate idempotent steps.
    const column = await queryRunner.query(
      `SELECT COUNT(*) AS count FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'services' AND COLUMN_NAME = 'service_type_id'`,
    );
    if (Number(column[0]?.count ?? 0) === 0) {
      await queryRunner.query(
        'ALTER TABLE `services` ADD COLUMN `service_type_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `category_id`',
      );
    }

    await queryRunner.query(
      'ALTER TABLE `services` MODIFY COLUMN `base_price_minor` BIGINT NULL DEFAULT NULL',
    );

    const index = await queryRunner.query(
      `SELECT COUNT(*) AS count FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'services' AND INDEX_NAME = 'idx_services_type'`,
    );
    if (Number(index[0]?.count ?? 0) === 0) {
      await queryRunner.query(
        'ALTER TABLE `services` ADD KEY `idx_services_type` (`service_type_id`, `is_active`)',
      );
    }

    const foreignKey = await queryRunner.query(
      `SELECT COUNT(*) AS count FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'services'
         AND CONSTRAINT_NAME = 'fk_svc_service_type' AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
    );
    if (Number(foreignKey[0]?.count ?? 0) === 0) {
      await queryRunner.query(
        'ALTER TABLE `services` ADD CONSTRAINT `fk_svc_service_type` ' +
          'FOREIGN KEY (`service_type_id`) REFERENCES `service_types`(`id`) ON DELETE SET NULL',
      );
    }

    for (const category of ServiceCatalog20260101000021.CATEGORIES) {
      const active = category.active ? 1 : 0;
      await queryRunner.query(
        'INSERT INTO `categories` (`id`, `parent_id`, `slug`, `name_en`, `name_am`, `is_active`, `active`, `sort_order`) ' +
          'VALUES (?, NULL, ?, ?, ?, ?, ?, ?) ' +
          'ON DUPLICATE KEY UPDATE `name_en` = VALUES(`name_en`), `name_am` = VALUES(`name_am`), ' +
          '`is_active` = VALUES(`is_active`), `active` = VALUES(`active`), `sort_order` = VALUES(`sort_order`)',
        [category.id, category.slug, category.nameEn, category.nameAm, active, active, category.sort],
      );
    }

    for (const category of ServiceCatalog20260101000021.CATEGORIES) {
      const services = ServiceCatalog20260101000021.SERVICE_TYPES[category.slug] ?? [];
      for (let index = 0; index < services.length; index += 1) {
        const [slug, nameEn, nameAm, descriptionEn, descriptionAm] = services[index];
        const id = uuidv5(
          `${category.slug}:${slug}`,
          ServiceCatalog20260101000021.NAMESPACE,
        );
        await queryRunner.query(
          'INSERT INTO `service_types` ' +
            '(`id`, `category_id`, `slug`, `name_en`, `name_am`, `description_en`, `description_am`, `is_active`, `sort_order`) ' +
            'VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?) ' +
            'ON DUPLICATE KEY UPDATE `name_en` = VALUES(`name_en`), `name_am` = VALUES(`name_am`), ' +
            '`description_en` = VALUES(`description_en`), `description_am` = VALUES(`description_am`), ' +
            '`is_active` = VALUES(`is_active`), `sort_order` = VALUES(`sort_order`)',
          [id, category.id, slug, nameEn, nameAm, descriptionEn, descriptionAm, (index + 1) * 10],
        );
      }
    }

    // Preserve legacy provider services: only map a row when its old title
    // exactly matches a curated service name. Everything else is left intact.
    await queryRunner.query(`
      UPDATE \`services\` s
      JOIN \`service_types\` st
        ON st.\`category_id\` = s.\`category_id\`
       AND LOWER(TRIM(st.\`name_en\`)) = LOWER(TRIM(s.\`title\`))
      SET s.\`service_type_id\` = st.\`id\`,
          s.\`name_en\` = st.\`name_en\`,
          s.\`name_am\` = st.\`name_am\`,
          s.\`description_en\` = st.\`description_en\`,
          s.\`description_am\` = st.\`description_am\`,
          s.\`title\` = st.\`name_en\`,
          s.\`description\` = COALESCE(NULLIF(s.\`description\`, ''), st.\`description_en\`)
      WHERE s.\`service_type_id\` IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('UPDATE `services` SET `base_price_minor` = 0 WHERE `base_price_minor` IS NULL');

    await queryRunner.query(`
      ALTER TABLE \`services\`
        DROP FOREIGN KEY \`fk_svc_service_type\`,
        DROP KEY \`idx_services_type\`,
        DROP COLUMN \`service_type_id\`,
        MODIFY COLUMN \`base_price_minor\` BIGINT NOT NULL DEFAULT 0
    `);

    await queryRunner.query('DROP TABLE IF EXISTS `service_types`');

    const addedIds = ServiceCatalog20260101000021.CATEGORIES
      .filter((category) => !['home-services', 'personal-care', 'technical-services', 'professional-services', 'uncategorized'].includes(category.slug))
      .map((category) => category.id);

    if (addedIds.length) {
      const placeholders = addedIds.map(() => '?').join(', ');
      await queryRunner.query(
        `DELETE FROM \`categories\`
         WHERE \`id\` IN (${placeholders})
           AND \`id\` NOT IN (SELECT DISTINCT \`category_id\` FROM \`services\`)
           AND \`id\` NOT IN (SELECT DISTINCT \`category_id\` FROM \`provider_skills\`)`,
        addedIds,
      );
    }

    await queryRunner.query(
      'UPDATE `categories` SET `name_en` = ?, `name_am` = NULL WHERE `id` = ?',
      ['Home Services', '00000003-0000-4000-a000-000000000001'],
    );
    await queryRunner.query(
      'UPDATE `categories` SET `name_en` = ?, `name_am` = NULL WHERE `id` = ?',
      ['Personal Care', '00000003-0000-4000-a000-000000000002'],
    );
    await queryRunner.query(
      'UPDATE `categories` SET `name_en` = ?, `name_am` = NULL WHERE `id` = ?',
      ['Technical Services', '00000003-0000-4000-a000-000000000003'],
    );
    await queryRunner.query(
      'UPDATE `categories` SET `name_en` = ?, `name_am` = NULL WHERE `id` = ?',
      ['Professional Services', '00000003-0000-4000-a000-000000000004'],
    );
    await queryRunner.query(
      'UPDATE `categories` SET `name_en` = ?, `name_am` = NULL WHERE `id` = ?',
      ['Uncategorized', '00000003-0000-4000-a000-000000000005'],
    );
  }
}
