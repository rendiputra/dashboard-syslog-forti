/**
 * ISO 3166-1 numeric (world-atlas) -> alpha-3 map.
 * The Natural Earth dataset uses numeric IDs ("360" = Indonesia); ECharts
 * matches on `properties.name`, so the converter injects ISO-3 there
 * and stores the original name in `properties.label` for tooltips.
 */
export const WORLD_NUMERIC_TO_ISO3: Record<string, string> = {
  "716": "ZWE", // Zimbabwe
  "894": "ZMB", // Zambia
  "887": "YEM", // Yemen
  "704": "VNM", // Vietnam
  "862": "VEN", // Venezuela
  "548": "VUT", // Vanuatu
  "860": "UZB", // Uzbekistan
  "858": "URY", // Uruguay
  "630": "PRI", // Puerto Rico
  "840": "USA", // United States of America
  "826": "GBR", // United Kingdom
  "804": "UKR", // Ukraine
  "800": "UGA", // Uganda
  "795": "TKM", // Turkmenistan
  "792": "TUR", // Turkey
  "788": "TUN", // Tunisia
  "780": "TTO", // Trinidad and Tobago
  "768": "TGO", // Togo
  "626": "TLS", // Timor-Leste
  "764": "THA", // Thailand
  "834": "TZA", // Tanzania
  "762": "TJK", // Tajikistan
  "158": "TWN", // Taiwan
  "760": "SYR", // Syria
  "756": "CHE", // Switzerland
  "752": "SWE", // Sweden
  "740": "SUR", // Suriname
  "729": "SDN", // Sudan
  "144": "LKA", // Sri Lanka
  "724": "ESP", // Spain
  "410": "KOR", // South Korea
  "710": "ZAF", // South Africa
  "706": "SOM", // Somalia
  "703": "SVK", // Slovakia
  "705": "SVN", // Slovenia
  "702": "SGP", // Singapore
  "694": "SLE", // Sierra Leone
  "688": "SRB", // Serbia
  "686": "SEN", // Senegal
  "682": "SAU", // Saudi Arabia
  "882": "WSM", // Samoa
  "646": "RWA", // Rwanda
  "643": "RUS", // Russia
  "642": "ROU", // Romania
  "634": "QAT", // Qatar
  "620": "PRT", // Portugal
  "616": "POL", // Poland
  "608": "PHL", // Philippines
  "604": "PER", // Peru
  "600": "PRY", // Paraguay
  "598": "PNG", // Papua New Guinea
  "591": "PAN", // Panama
  "586": "PAK", // Pakistan
  "512": "OMN", // Oman
  "578": "NOR", // Norway
  "408": "PRK", // North Korea
  "566": "NGA", // Nigeria
  "562": "NER", // Niger
  "558": "NIC", // Nicaragua
  "554": "NZL", // New Zealand
  "528": "NLD", // Netherlands
  "524": "NPL", // Nepal
  "516": "NAM", // Namibia
  "508": "MOZ", // Mozambique
  "504": "MAR", // Morocco
  "732": "ESH", // W. Sahara
  "499": "MNE", // Montenegro
  "496": "MNG", // Mongolia
  "498": "MDA", // Moldova
  "484": "MEX", // Mexico
  "478": "MRT", // Mauritania
  "466": "MLI", // Mali
  "458": "MYS", // Malaysia
  "454": "MWI", // Malawi
  "450": "MDG", // Madagascar
  "442": "LUX", // Luxembourg
  "440": "LTU", // Lithuania
  "434": "LBY", // Libya
  "430": "LBR", // Liberia
  "426": "LSO", // Lesotho
  "422": "LBN", // Lebanon
  "428": "LVA", // Latvia
  "418": "LAO", // Laos
  "417": "KGZ", // Kyrgyzstan
  "414": "KWT", // Kuwait
  "404": "KEN", // Kenya
  "398": "KAZ", // Kazakhstan
  "400": "JOR", // Jordan
  "392": "JPN", // Japan
  "388": "JAM", // Jamaica
  "380": "ITA", // Italy
  "376": "ISR", // Israel
  "275": "PSE", // Palestine
  "372": "IRL", // Ireland
  "368": "IRQ", // Iraq
  "364": "IRN", // Iran
  "360": "IDN", // Indonesia
  "356": "IND", // India
  "352": "ISL", // Iceland
  "348": "HUN", // Hungary
  "340": "HND", // Honduras
  "332": "HTI", // Haiti
  "328": "GUY", // Guyana
  "624": "GNB", // Guinea-Bissau
  "324": "GIN", // Guinea
  "320": "GTM", // Guatemala
  "300": "GRC", // Greece
  "288": "GHA", // Ghana
  "276": "DEU", // Germany
  "268": "GEO", // Georgia
  "270": "GMB", // Gambia
  "266": "GAB", // Gabon
  "250": "FRA", // France
  "260": "ATF", // Fr. S. Antarctic Lands
  "246": "FIN", // Finland
  "242": "FJI", // Fiji
  "231": "ETH", // Ethiopia
  "233": "EST", // Estonia
  "232": "ERI", // Eritrea
  "222": "SLV", // El Salvador
  "818": "EGY", // Egypt
  "218": "ECU", // Ecuador
  "214": "DOM", // Dominican Rep.
  "262": "DJI", // Djibouti
  "304": "GRL", // Greenland
  "208": "DNK", // Denmark
  "203": "CZE", // Czechia
  "196": "CYP", // Cyprus
  "192": "CUB", // Cuba
  "191": "HRV", // Croatia
  "188": "CRI", // Costa Rica
  "180": "COD", // Dem. Rep. Congo
  "178": "COG", // Congo
  "170": "COL", // Colombia
  "156": "CHN", // China
  "152": "CHL", // Chile
  "148": "TCD", // Chad
  "124": "CAN", // Canada
  "120": "CMR", // Cameroon
  "116": "KHM", // Cambodia
  "104": "MMR", // Myanmar
  "108": "BDI", // Burundi
  "854": "BFA", // Burkina Faso
  "100": "BGR", // Bulgaria
  "076": "BRA", // Brazil
  "072": "BWA", // Botswana
  "068": "BOL", // Bolivia
  "064": "BTN", // Bhutan
  "204": "BEN", // Benin
  "084": "BLZ", // Belize
  "056": "BEL", // Belgium
  "112": "BLR", // Belarus
  "050": "BGD", // Bangladesh
  "044": "BHS", // Bahamas
  "031": "AZE", // Azerbaijan
  "040": "AUT", // Austria
  "036": "AUS", // Australia
  "032": "ARG", // Argentina
  "024": "AGO", // Angola
  "012": "DZA", // Algeria
  "004": "AFG", // Afghanistan
  "010": "ATA", // Antarctica
  "336": "VAT", // Vatican
  "583": "FSM", // Micronesia
  "584": "MHL", // Marshall Is.
  "580": "MNP", // N. Mariana Is.
  "850": "VIR", // U.S. Virgin Is.
  "316": "GUM", // Guam
  "016": "ASM", // American Samoa
  "239": "SGS", // S. Geo. and the Is.
  "086": "IOT", // Br. Indian Ocean Ter.
  "654": "SHN", // Saint Helena
  "612": "PCN", // Pitcairn Is.
  "660": "AIA", // Anguilla
  "238": "FLK", // Falkland Is.
  "136": "CYM", // Cayman Is.
  "060": "BMU", // Bermuda
  "092": "VGB", // British Virgin Is.
  "796": "TCA", // Turks and Caicos Is.
  "500": "MSR", // Montserrat
  "832": "JEY", // Jersey
  "831": "GGY", // Guernsey
  "833": "IMN", // Isle of Man
  "784": "ARE", // United Arab Emirates
  "748": "SWZ", // eSwatini
  "728": "SSD", // S. Sudan
  "090": "SLB", // Solomon Is.
  "674": "SMR", // San Marino
  "670": "VCT", // St. Vin. and Gren.
  "662": "LCA", // Saint Lucia
  "659": "KNX", // St. Kitts and Nevis
  "533": "ABW", // Aruba
  "531": "CUW", // Curaçao
  "492": "MCO", // Monaco
  "480": "MUS", // Mauritius
  "470": "MLT", // Malta
  "807": "MKD", // Macedonia
  "663": "MAF", // St-Martin
  "652": "BLM", // St-Barthélemy
  "258": "PYF", // Fr. Polynesia
  "540": "NCL", // New Caledonia
  "212": "DMA", // Dominica
  "174": "COM", // Comoros
  "446": "MAC", // Macao
  "344": "HKG", // Hong Kong
  "140": "CAF", // Central African Rep.
  "070": "BIH", // Bosnia and Herz.
  "048": "BHR", // Bahrain
  "051": "ARM", // Armenia
  "020": "AND", // Andorra
  "008": "ALB", // Albania
  "534": "SXM", // Sint Maarten
  "776": "TON", // Tonga
  "690": "SYC", // Seychelles
  "678": "STP", // São Tomé and Principe
  "585": "PLW", // Palau
  "570": "NIU", // Niue
  "184": "COK", // Cook Is.
  "520": "NRU", // Nauru
  "462": "MDV", // Maldives
  "438": "LIE", // Liechtenstein
  "296": "KIR", // Kiribati
  "308": "GRD", // Grenada
  "666": "SPM", // St. Pierre and Miquelon
  "876": "WLF", // Wallis and Futuna Is.
  "248": "ALA", // Åland
  "226": "GNQ", // Eq. Guinea
  "234": "FRO", // Faeroe Is.
  "384": "CIV", // Côte d'Ivoire
  "132": "CPV", // Cabo Verde
  "096": "BRN", // Brunei
  "052": "BRB", // Barbados
  "334": "HMD", // Heard I. and McDonald Is.
  "574": "NFK", // Norfolk Island
  "028": "ATG", // Antigua and Barb.
};

export const WORLD_ISO3_TO_NUMERIC: Record<string, string> = Object.fromEntries(
  Object.entries(WORLD_NUMERIC_TO_ISO3).map(([n, i3]) => [i3, n]),
);

/**
 * Fallback for Natural Earth geometries without an ISO numeric ID.
 * Keys are the exact names in the 50m dataset's properties.name.
 */
export const WORLD_NAME_TO_ISO3: Record<string, string> = {
  Somaliland: "SOL",
  Kosovo: "UNK",
  "N. Cyprus": "CYP",
  "Indian Ocean Ter.": "IOT",
  "Siachen Glacier": "XSIA",
};
