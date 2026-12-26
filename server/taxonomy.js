// Alt kateqoriyalar və onlara xas dinamik sahələr.
// Sahə tipləri: select (options), number, text (options varsa datalist kimi işləyir)

const phoneBrands = ['Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Honor', 'Oppo', 'Vivo', 'Realme', 'OnePlus', 'Nokia', 'Google', 'Digər'];
const phoneModels = {
  Apple: ['iPhone 17 Pro Max', 'iPhone 17 Pro', 'iPhone 17', 'iPhone 16 Pro Max', 'iPhone 16 Pro', 'iPhone 16', 'iPhone 15 Pro Max', 'iPhone 15 Pro', 'iPhone 15', 'iPhone 14 Pro Max', 'iPhone 14 Pro', 'iPhone 14', 'iPhone 13 Pro Max', 'iPhone 13 Pro', 'iPhone 13', 'iPhone 12 Pro Max', 'iPhone 12', 'iPhone 11 Pro Max', 'iPhone 11', 'iPhone XS Max', 'iPhone XR', 'iPhone X'],
  Samsung: ['Galaxy S25 Ultra', 'Galaxy S25', 'Galaxy S24 Ultra', 'Galaxy S24', 'Galaxy S23 Ultra', 'Galaxy S23', 'Galaxy S22 Ultra', 'Galaxy S21', 'Galaxy Z Fold6', 'Galaxy Z Flip6', 'Galaxy A56', 'Galaxy A55', 'Galaxy A54', 'Galaxy A35', 'Galaxy A34', 'Galaxy A15', 'Galaxy A14', 'Galaxy Note 20 Ultra'],
  Xiaomi: ['Xiaomi 15 Pro', 'Xiaomi 15', 'Xiaomi 14', 'Xiaomi 13', 'Redmi Note 14 Pro', 'Redmi Note 13 Pro', 'Redmi Note 12', 'Redmi 13C', 'Redmi 12', 'Poco X7 Pro', 'Poco X6 Pro', 'Poco F6', 'Poco F5', 'Poco M6'],
  Huawei: ['Pura 70 Ultra', 'P60 Pro', 'Mate 60 Pro', 'Mate 50 Pro', 'Nova 12', 'Nova 11', 'Y9', 'Y7'],
  Honor: ['Magic 7 Pro', 'Magic 6 Pro', 'Honor 200', 'Honor 90', 'Honor X9b', 'Honor X8b'],
  Oppo: ['Find X8 Pro', 'Reno 12', 'Reno 11', 'A98', 'A78', 'A58'],
  Vivo: ['X200 Pro', 'X100 Pro', 'V40', 'V30', 'Y28', 'Y18'],
  Realme: ['GT 7 Pro', 'Realme 13 Pro', 'Realme 12', 'Realme C67', 'Realme C53'],
  OnePlus: ['13', '12', '11', 'Nord 4', 'Nord CE4'],
  Nokia: ['G42', 'G22', 'C32', 'C22'],
  Google: ['Pixel 9 Pro', 'Pixel 9', 'Pixel 8 Pro', 'Pixel 8', 'Pixel 7'],
};
const carBrands = ['Mercedes-Benz', 'BMW', 'Toyota', 'Hyundai', 'Kia', 'Lada (VAZ)', 'Nissan', 'Honda', 'Volkswagen', 'Audi', 'Ford', 'Chevrolet', 'Mazda', 'Mitsubishi', 'Lexus', 'Opel', 'Renault', 'Peugeot', 'Subaru', 'Volvo', 'Porsche', 'Land Rover', 'Geely', 'Chery', 'BYD', 'Digər'];
const carModels = {
  'Mercedes-Benz': ['C200', 'C300', 'E200', 'E300', 'E350', 'S500', 'S550', 'G63', 'GLC300', 'GLE350', 'A200', 'CLA250', 'Vito', 'Sprinter', '190'],
  BMW: ['320i', '328i', '528i', '530i', '535i', '740i', 'X3', 'X5', 'X6', 'M3', 'M5'],
  Toyota: ['Camry', 'Corolla', 'Prius', 'Land Cruiser', 'Prado', 'RAV4', 'Highlander', 'Hilux', 'Avalon', 'C-HR'],
  Hyundai: ['Sonata', 'Elantra', 'Tucson', 'Santa Fe', 'Accent', 'i30', 'Kona', 'Palisade', 'Staria', 'H100'],
  Kia: ['K5', 'Optima', 'Sportage', 'Sorento', 'Rio', 'Cerato', 'Seltos', 'Carnival', 'K900'],
  'Lada (VAZ)': ['Vesta', 'Granta', 'Niva', '2107', '2106', '2101', 'Priora', 'Kalina', 'Largus'],
  Nissan: ['Tiida', 'Sunny', 'Altima', 'Patrol', 'Qashqai', 'X-Trail', 'Juke', 'Navara'],
  Honda: ['Accord', 'Civic', 'CR-V', 'Pilot', 'Fit'],
  Volkswagen: ['Passat', 'Golf', 'Tiguan', 'Jetta', 'Polo', 'Touareg', 'Transporter'],
  Audi: ['A4', 'A6', 'A8', 'Q3', 'Q5', 'Q7', 'TT'],
  Lexus: ['ES300h', 'ES350', 'RX350', 'LX570', 'GX460', 'IS250'],
  Chevrolet: ['Malibu', 'Cruze', 'Aveo', 'Captiva', 'Tahoe', 'Nexia', 'Lacetti', 'Cobalt'],
  Ford: ['Fusion', 'Focus', 'Fiesta', 'Mustang', 'Explorer', 'Transit'],
};
const cond = { name: 'vəziyyə', label: 'Vəziyyəti', type: 'select', options: ['Yeni', 'İşlənmiş', 'İdeal vəziyyətdə', 'Orta vəziyyətdə'] };

const num = (name, label, extra = {}) => ({ name, label, type: 'number', ...extra });
const sel = (name, label, options, extra = {}) => ({ name, label, type: 'select', options, ...extra });
const txt = (name, label, extra = {}) => ({ name, label, type: 'text', ...extra });
const dep = (name, label, dependsOn, optionsMap) => ({ name, label, type: 'text', dependsOn, optionsMap });

// each: [slug, az-name, icon, fields[]]
export const TAXONOMY = {
  'daşınmaz-emlak': [
    ['yeni-tikili', 'Yeni tikili mənzil', '🏢', [
      sel('otaq', 'Otaq sayı', ['1', '2', '3', '4', '5', '6+']),
      num('sahe', 'Sahə (m²)'), num('mertebe', 'Mərtəbə'), num('mertebe_sayi', 'Mərtəbə sayı'),
      sel('temir', 'Təmir', ['Təmirli', 'Təmirsiz', 'Qismən təmirli']),
    ]],
    ['kohene-tikili', 'Köhnə tikili mənzil', '🏚️', [
      sel('otaq', 'Otaq sayı', ['1', '2', '3', '4', '5', '6+']),
      num('sahe', 'Sahə (m²)'), num('mertebe', 'Mərtəbə'),
      sel('temir', 'Təmir', ['Təmirli', 'Təmirsiz', 'Qismən təmirli']),
    ]],
    ['ev-villa', 'Ev / Villa', '🏡', [
      sel('otaq', 'Otaq sayı', ['2', '3', '4', '5', '6', '7+']),
      num('sahe', 'Sahə (m²)'), num('torpaq_sahe', 'Torpaq (sot)'),
      sel('temir', 'Təmir', ['Təmirli', 'Təmirsiz', 'Qismən təmirli']),
    ]],
    ['torpaq', 'Torpaq', '🌍', [num('torpaq_sahe', 'Sahə (sot)'), sel('tip', 'Növü', ['Torpaq sahəsi', 'Bağ', 'Ferma'])]],
    ['ofis', 'Ofis', '🏦', [num('sahe', 'Sahə (m²)'), sel('temir', 'Təmir', ['Təmirli', 'Təmirsiz'])]],
    ['ticaret-obyekti', 'Ticarət obyekti', '🏪', [num('sahe', 'Sahə (m²)'), txt('obyekt_tip', 'Obyekt növü')]],
    ['qaraj', 'Qaraj', '🅿️', [num('sahe', 'Sahə (m²)')]],
  ],
  'nəqliyyat': [
    ['avtomobil', 'Avtomobil', '🚗', [
      sel('marka', 'Marka', carBrands, { required: true }),
      dep('model', 'Model', 'marka', carModels),
      num('il', 'Buraxılış ili', { min: 1950, max: 2027 }),
      sel('ban', 'Ban növü', ['Sedan', 'Universal', 'Hatchback', 'Kupe', 'Krossover', 'SUV', 'Pikap', 'Minivan', 'Karboniet', 'Kabriolet', 'Digər']),
      sel('yanacaq', 'Yanacaq', ['Benzin', 'Dizel', 'Qaz', 'Elektro', 'Hibrid']),
      num('muherrak', 'Mühərrik (L)', { step: 0.1 }),
      num('yurus', 'Yürüş (km)'),
      sel('suret', 'Sürət qutusu', ['Avtomat', 'Mexaniki', 'Robot', 'Tiptronik']),
      sel('reng', 'Rəng', ['Ağ', 'Qara', 'Gümüşü', 'Boz', 'Mavi', 'Qırmızı', 'Yaşıl', 'Sarı', 'Qəhvəyi', 'Digər']),
    ]],
    ['motosikl', 'Motosikl / Skuter', '🏍️', [
      sel('marka', 'Marka', ['Honda', 'Yamaha', 'Suzuki', 'Kawasaki', 'KTM', 'BMW', 'Harley-Davidson', 'Zontes', 'Kuba', 'Digər']),
      txt('model', 'Model'), num('il', 'İl'), num('yurus', 'Yürüş (km)'),
    ]],
    ['yuk-avtobus', 'Yük maşını / Avtobus', '🚛', [
      txt('marka', 'Marka'), txt('model', 'Model'), num('il', 'İl'),
      sel('yanacaq', 'Yanacaq', ['Benzin', 'Dizel', 'Qaz']), num('yurus', 'Yürüş (km)'),
    ]],
    ['su-nəqliyyati', 'Su nəqliyyatı', '🚤', [txt('tip', 'Növü'), num('il', 'İl')]],
    ['ehtiyat-hisseleri', 'Ehtiyat hissələri', '⚙️', [
      txt('hisseyi', 'Hissənin adı'), sel('marka', 'Avtomobil markası', carBrands), cond,
    ]],
  ],
  'elektronika': [
    ['telefon', 'Telefon', '📱', [
      sel('marka', 'Marka', phoneBrands, { required: true }),
      dep('model', 'Model', 'marka', phoneModels),
      sel('yaddas', 'Yaddaş', ['16 GB', '32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB']),
      sel('ram', 'RAM', ['2 GB', '3 GB', '4 GB', '6 GB', '8 GB', '12 GB', '16 GB']),
      num('ekran', 'Ekran (düym)', { step: 0.1 }),
      sel('reng', 'Rəng', ['Qara', 'Ağ', 'Mavi', 'Qızılı', 'Yaşıl', 'Bənövşəyi', 'Qırmızı', 'Digər']),
      cond,
    ]],
    ['noutbuk', 'Noutbuk', '💻', [
      sel('marka', 'Marka', ['Apple', 'HP', 'Lenovo', 'Dell', 'Asus', 'Acer', 'MSI', 'Samsung', 'Huawei', 'Digər']),
      txt('model', 'Model'),
      sel('ram', 'RAM', ['4 GB', '8 GB', '16 GB', '32 GB', '64 GB']),
      sel('yaddas', 'Yaddaş', ['128 GB', '256 GB', '512 GB', '1 TB', '2 TB']),
      txt('prosessor', 'Prosessor', { options: ['Intel i3', 'Intel i5', 'Intel i7', 'Intel i9', 'Ryzen 3', 'Ryzen 5', 'Ryzen 7', 'Apple M1', 'Apple M2', 'Apple M3', 'Apple M4'] }),
      num('ekran', 'Ekran (düym)', { step: 0.1 }),
      cond,
    ]],
    ['planset', 'Planşet', '📲', [
      sel('marka', 'Marka', ['Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Lenovo', 'Honor', 'Digər']),
      txt('model', 'Model', { options: ['iPad Pro', 'iPad Air', 'iPad', 'iPad mini', 'Galaxy Tab S9', 'Galaxy Tab A9', 'Redmi Pad', 'MatePad'] }),
      sel('yaddas', 'Yaddaş', ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB']),
      num('ekran', 'Ekran (düym)', { step: 0.1 }), cond,
    ]],
    ['televizor', 'Televizor', '📺', [
      sel('marka', 'Marka', ['Samsung', 'LG', 'Sony', 'TCL', 'Hisense', 'Philips', 'Xiaomi', 'Digər']),
      num('ekran', 'Ekran (düym)'),
      sel('tip', 'Tipi', ['LED', 'OLED', 'QLED', 'Smart TV', 'Adi']), cond,
    ]],
    ['audio', 'Audio / Qulaqlıq', '🎧', [
      txt('marka', 'Marka'), txt('tip', 'Növü', { options: ['Qulaqlıq', 'Səs sistemi', 'Soundbar', 'Mikrofon', 'Portativ dinamik'] }), cond,
    ]],
    ['foto-kamera', 'Foto / Kamera', '📷', [
      sel('marka', 'Marka', ['Canon', 'Nikon', 'Sony', 'Fujifilm', 'Panasonic', 'GoPro', 'DJI', 'Digər']), txt('model', 'Model'), cond,
    ]],
    ['oyun-konsollari', 'Oyun konsolları', '🎮', [
      sel('model', 'Model', ['PlayStation 5', 'PlayStation 5 Pro', 'PlayStation 4', 'Xbox Series X', 'Xbox Series S', 'Nintendo Switch', 'Nintendo Switch 2', 'Steam Deck']),
      sel('yaddas', 'Yaddaş', ['512 GB', '825 GB', '1 TB', '2 TB']), cond,
    ]],
    ['komputer-hisseleri', 'Kompüter hissələri', '🖥️', [
      sel('hisseyi', 'Hissə', ['Videokart', 'Prosessor', 'Ana plata', 'RAM', 'SSD/HDD', 'Monitor', 'Klaviatura', 'Siçan', 'Blok', 'Digər']),
      txt('model', 'Model'), cond,
    ]],
    ['saat-qadin', 'Smart saat', '⌚', [
      sel('marka', 'Marka', ['Apple', 'Samsung', 'Huawei', 'Xiaomi', 'Amazfit', 'Digər']),
      txt('model', 'Model', { options: ['Apple Watch Ultra 2', 'Apple Watch Series 10', 'Apple Watch SE', 'Galaxy Watch 7', 'Galaxy Watch 6'] }), cond,
    ]],
  ],
  'ev-və-bağ': [
    ['mebel', 'Mebel', '🛋️', [
      sel('tip', 'Növü', ['Divan', 'Kreslo', 'Stol', 'Stul', 'Yataq', 'Dolab', 'Komed', 'Mətbəx mebeli', 'Digər']), cond,
    ]],
    ['ev-esyalari', 'Ev əşyaları', '🏠', [
      txt('tip', 'Növü', { options: ['Lampa', 'Xalça', 'Qab-qacaq', 'Pərdə', 'Yorgan', 'Dekor', 'Kirpi', 'Digər'] }), cond,
    ]],
    ['isliqlandirma', 'İşıqlandırma', '💡', [
      sel('tip', 'Növü', ['Lampa', 'Lüster', 'Bra', 'Masa lampası', 'LED lent', 'Prozektor']), cond,
    ]],
    ['meishet-texnikasi', 'Məişət texnikası', '🧺', [
      sel('tip', 'Növü', ['Paltaryuyan', 'Soyuducu', 'Qabyuyan', 'Mikrodalğa', 'Plitə', 'Tozsoran', 'Kondisioner', 'Digər']),
      sel('marka', 'Marka', ['Samsung', 'LG', 'Bosch', 'Beko', 'Arçelik', 'Indesit', 'Digər']), cond,
    ]],
    ['bag-inventar', 'Bağ inventarı', '🌱', [txt('tip', 'Növü'), cond]],
  ],
  'geyim': [
    ['kişi-geyimi', 'Kişi geyimi', '👔', [
      sel('tip', 'Növü', ['Kostyum', 'Köynək', 'Şalvar', 'Pencək', 'T-shirt', 'Jeans', 'Digər']),
      sel('olcu', 'Ölçü', ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']), cond,
    ]],
    ['qadin-geyimi', 'Qadın geyimi', '👗', [
      sel('tip', 'Növü', ['Don', 'Köynək', 'Şalvar', 'Ətək', 'Pencək', 'Digər']),
      sel('olcu', 'Ölçü', ['XS', 'S', 'M', 'L', 'XL', 'XXL']), cond,
    ]],
    ['ayaqqabi', 'Ayaqqabı', '👟', [
      sel('olcu', 'Ölçü', ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46']),
      txt('marka', 'Marka', { options: ['Nike', 'Adidas', 'Puma', 'New Balance', 'Digər'] }), cond,
    ]],
    ['aksesuar', 'Aksesuar / Saat', '👜', [txt('tip', 'Növü', { options: ['Saat', 'Sumka', 'Qolbaq', 'Zəncir', 'Sırğa', 'Kəmər'] }), cond]],
  ],
  'uşaq-dünyasi': [
    ['oyuncaq', 'Oyuncaq', '🧸', [txt('tip', 'Növü'), sel('yas', 'Yaş', ['0-1', '1-3', '3-6', '6-10', '10+']), cond]],
    ['usaq-arabasi', 'Uşaq arabası', '🍼', [txt('marka', 'Marka'), cond]],
    ['usaq-mebeli', 'Uşaq mebeli', '🛏️', [txt('tip', 'Növü'), cond]],
    ['usaq-geyimi', 'Uşaq geyimi', '👶', [sel('yas', 'Yaş', ['0-1', '1-3', '3-6', '6-10', '10-14']), cond]],
  ],
  'heyvanlar': [
    ['it', 'İt', '🐕', [txt('cins', 'Cinsi', { options: ['Haski', 'Alabaý', 'Qafqaz çoban iti', 'Nemec ovcarkası', 'Pitbul', 'Buldog', 'Korgi', 'Taksi'] }), txt('yas', 'Yaşı')]],
    ['pişik', 'Pişik', '🐈', [txt('cins', 'Cinsi', { options: ['Şotland', 'Britan', 'Pers', 'Siyam', 'Digər'] }), txt('yas', 'Yaşı')]],
    ['qus', 'Quş', '🦜', [txt('cins', 'Növü')]],
    ['baliq', 'Balıq / Akvarium', '🐠', [txt('tip', 'Növü')]],
  ],
  'xidmətlər': [
    ['temir-xidmeti', 'Təmir xidməti', '🔧', [txt('tip', 'İşin növü', { options: ['Məişət texnikası', 'Kompüter', 'Telefon', 'Avtomobil', 'Ev təmiri'] }), txt('tecrube', 'Təcrübə')]],
    ['tedris', 'Tədris / Repepetitor', '📚', [txt('fenn', 'Fənn'), txt('tecrube', 'Təcrübə')]],
    ['neqliyyat-xidmeti', 'Nəqliyyat xidməti', '🚚', [txt('tip', 'Növü', { options: ['Yük daşıma', 'Taksi', 'Transfer', 'Evakuator'] })]],
    ['it-xidmeti', 'IT xidməti', '💻', [txt('tip', 'Növü', { options: ['Veb sayt', 'Mobil tətbiq', 'Dizayn', 'SMM', 'Digər'] })]],
    ['digər-xidmet', 'Digər xidmət', '🛠️', [txt('tip', 'İşin növü')]],
  ],
  'iş': [
    ['vakansiya', 'Vakansiya', '💼', [
      txt('vezife', 'Vəzifə'),
      sel('qrafik', 'Qrafik', ['Tam iş günü', 'Yarım günlük', 'Uzaqdan', 'Növbəli']),
      num('maas', 'Maaş (AZN)'),
    ]],
    ['cv-rezume', 'CV / Rezume', '📄', [txt('sahe', 'Sahə'), txt('tecrube', 'Təcrübə')]],
  ],
  'hobbi': [
    ['idman-inventari', 'İdman inventarı', '⚽', [txt('tip', 'Növü', { options: ['Velosiped', 'Trenajor', 'Futbol', 'İdman geyimi', 'Digər'] }), cond]],
    ['musiqi-aletleri', 'Musiqi alətləri', '🎸', [txt('tip', 'Alət', { options: ['Gitara', 'Piano', 'Skripka', 'Zurna', 'Nağara', 'Sintezator'] }), cond]],
    ['kitab', 'Kitab', '📚', [txt('muellif', 'Müəllif'), sel('dil', 'Dil', ['Azərbaycan', 'Türk', 'Rus', 'İngilis'])]],
    ['kolleksiya', 'Kolleksiya', '🪙', [txt('tip', 'Növü')]],
  ],
  'digər': [
    ['digər-umumi', 'Digər', '📦', []],
  ],
};

export const ATTR_LABELS = {};
for (const subs of Object.values(TAXONOMY)) {
  for (const [, , , fields] of subs) {
    for (const f of fields) ATTR_LABELS[f.name] = f.label;
  }
}
