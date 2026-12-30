import * as THREE from "three";
import { latLonToLocal, localToLatLon } from "./geo/projection.js";
import {
  loadBinaryGeometry,
  loadTerrainGrid,
  disableRaycastIfReleased,
  releaseGeometryCpuArrays,
  getReleasedCpuBytes,
  getScheduledCpuReleaseBytes,
  getNyc3LoadedCount,
  attachPerAttributeCpuRelease,
} from "./loaders/binaryLoader.js";
import { createSkySystem, MOOD_PRESETS } from "./shaders/skySystem.js";
import { createCloudSystem } from "./shaders/cloudSystem.js";
import { createPostProcessPipeline } from "./shaders/postProcess.js";
import { createCameraController } from "./controls/cameraController.js";
import { createFramePacer, computeOptimalMaxDpr } from "./core/framePacer.js";
import { createTiledGroundLayer } from "./world/groundTileGrid.js";

// Exact 16-Archetype NYC Architectural Styles matching world-compiler & buildingMaterial v5
const STYLE_LABELS = [
  "SoHo铸铁阁楼 (Cast-Iron Loft)",
  "经典褐石联排 (Brownstone / Rowhouse)",
  "红砖消防梯公寓 (Red-Brick Tenement)",
  "战前石灰岩豪宅 (Limestone Co-op)",
  "装饰艺术摩天楼 (Art Deco)",
  "密斯青铜幕墙 (Miesian Bronze)",
  "粗野主义混凝土 (Brutalist Concrete)",
  "后现代红花岗岩 (Postmodern Granite)",
  "当代镜面玻璃 (Modern Glass)",
  "斜交网格玻璃 (Diagrid Glass)",
  "竖向翼片高层 (Terracotta Fin)",
  "布杂艺术石材 (Beaux-Arts Stone)",
  "哥特复兴石材 (Gothic Revival)",
  "红砖工业仓库 (Industrial Brick)",
  "战后红砖社区 (Post-War Brick)",
  "中城商业零售 (Midtown Retail)",
];

// Authoritative metadata for all 89 Pure-Code Hero Landmarks (17 original + 12 Phase-4 + 60 District-Guild icons)
// with exact verified NYC DoITT BINs, WGS84 coordinates, heights, and bilingual search aliases.
const HERO_CATALOG = [
  {
    bin: 1015862,
    heroName: "Empire State Building",
    groupName: "Empire_State_Building",
    aliases: ["esb", "empire state", "帝国大厦"],
    name: "Empire State Building",
    nameZh: "帝国大厦",
    addr: "350 5th Avenue",
    heightM: 381.0,
    year: 1931,
    style: 4,
    floors: 102,
    district: "Midtown Manhattan (曼哈顿中城)",
    lat: 40.7484405,
    lon: -73.9856644,
    rad: 58,
  },
  {
    bin: 1088469,
    heroName: "One World Trade Center",
    groupName: "One_World_Trade_Center",
    aliases: ["1wtc", "one wtc", "freedom tower", "世贸一号", "世贸中心"],
    name: "One World Trade Center",
    nameZh: "世贸中心一号大楼",
    addr: "285 Fulton Street",
    heightM: 541.3,
    year: 2014,
    style: 8,
    floors: 104,
    district: "Lower Manhattan / Financial District (下城金融区)",
    lat: 40.712742,
    lon: -74.013382,
    rad: 42,
  },
  {
    bin: 1036156,
    heroName: "Chrysler Building",
    groupName: "Chrysler_Building",
    aliases: ["chrysler", "克莱斯勒", "克莱斯勒大厦"],
    name: "Chrysler Building",
    nameZh: "克莱斯勒大厦",
    addr: "405 Lexington Avenue",
    heightM: 318.9,
    year: 1930,
    style: 4,
    floors: 77,
    district: "Midtown East (曼哈顿中城东)",
    lat: 40.751621,
    lon: -73.975502,
    rad: 38,
  },
  {
    bin: 1022581,
    heroName: "One Times Square",
    groupName: "Times_Square",
    aliases: ["times square", "one times square", "times_square", "one_times_square", "times_square_tkts", "tkts", "duffy square", "时代广场"],
    name: "One Times Square · Times Square",
    nameZh: "时代广场 · 时代广场一号",
    addr: "1 Times Square / 1475 Broadway",
    heightM: 111.0,
    year: 1904,
    style: 15,
    floors: 25,
    district: "Midtown · Times Square (时代广场)",
    lat: 40.75622,
    lon: -73.98656,
    rad: 26,
  },
  {
    bin: 1035381,
    heroName: "Grand Central Terminal",
    groupName: "Grand_Central_Terminal",
    aliases: ["grand central", "grand_central", "grand_central_terminal", "中央车站", "大中央车站"],
    name: "Grand Central Terminal",
    nameZh: "中央车站",
    addr: "89 East 42nd Street",
    heightM: 45.8,
    year: 1913,
    style: 11,
    floors: 6,
    district: "Midtown East (曼哈顿中城东)",
    lat: 40.75273,
    lon: -73.97722,
    rad: 62,
  },
  {
    bin: 1076262,
    heroName: "30 Rockefeller Plaza",
    groupName: "30_Rockefeller_Plaza",
    aliases: ["30 rock", "comcast building", "rockefeller", "30_rockefeller_plaza", "洛克菲勒", "洛克菲勒中心"],
    name: "30 Rockefeller Plaza (Comcast Building)",
    nameZh: "洛克菲勒中心 30 号",
    addr: "30 Rockefeller Plaza",
    heightM: 259.1,
    year: 1933,
    style: 4,
    floors: 70,
    district: "Midtown Manhattan (曼哈顿中城)",
    lat: 40.75915,
    lon: -73.97967,
    rad: 52,
  },
  {
    bin: 1016278,
    heroName: "Flatiron Building",
    groupName: "Flatiron_Building",
    aliases: ["flatiron", "熨斗大厦", "熨斗"],
    name: "Flatiron Building",
    nameZh: "熨斗大厦",
    addr: "175 5th Avenue",
    heightM: 86.9,
    year: 1902,
    style: 11,
    floors: 22,
    district: "Flatiron District (熨斗区)",
    lat: 40.74106,
    lon: -73.98969,
    rad: 26,
  },
  {
    bin: 1036474,
    heroName: "Citigroup Center",
    groupName: "Citigroup_Center",
    aliases: ["citigroup", "601 lexington", "花旗中心", "花旗集团中心"],
    name: "601 Lexington Avenue (Citigroup Center)",
    nameZh: "花旗集团中心",
    addr: "601 Lexington Avenue",
    heightM: 278.9,
    year: 1977,
    style: 5,
    floors: 59,
    district: "Midtown East (曼哈顿中城东)",
    lat: 40.75852,
    lon: -73.97028,
    rad: 34,
  },
  {
    bin: 1088817,
    extraBins: [1035787],
    heroName: "432 Park Avenue",
    groupName: "432_Park_Avenue",
    aliases: ["432 park", "公园大道432", "亿万富豪大道"],
    name: "432 Park Avenue",
    nameZh: "公园大道 432 号",
    addr: "432 Park Avenue",
    heightM: 425.7,
    year: 2015,
    style: 8,
    floors: 85,
    district: "Midtown · Billionaires' Row (亿万富豪大道)",
    lat: 40.76160,
    lon: -73.97183,
    rad: 22,
  },
  {
    bin: 1087167,
    heroName: "Woolworth Building",
    groupName: "Woolworth_Building",
    aliases: ["woolworth", "伍尔沃斯"],
    name: "Woolworth Building",
    nameZh: "伍尔沃斯大楼",
    addr: "233 Broadway",
    heightM: 241.4,
    year: 1913,
    style: 12,
    floors: 58,
    district: "Lower Manhattan / Civic Center (市政中心)",
    lat: 40.71244,
    lon: -74.00831,
    rad: 36,
  },
  {
    bin: 1089309,
    heroName: "WTC Oculus",
    groupName: "WTC_Oculus",
    aliases: ["oculus", "world trade center oculus", "世贸交通枢纽"],
    name: "World Trade Center Oculus",
    nameZh: "世贸交通枢纽 Oculus",
    addr: "185 Greenwich Street",
    heightM: 48.0,
    year: 2016,
    style: 11,
    floors: 3,
    district: "Lower Manhattan (下城金融区)",
    lat: 40.71158,
    lon: -74.01142,
    rad: 48,
  },
  {
    bin: 1090391,
    extraBins: [1090967],
    heroName: "Vessel",
    groupName: "Hudson_Yards_Vessel",
    aliases: ["vessel", "hudson yards vessel", "哈德逊广场", "大松果"],
    name: "Vessel at Hudson Yards",
    nameZh: "哈德逊广场 Vessel",
    addr: "20 Hudson Yards",
    heightM: 46.0,
    year: 2019,
    style: 11,
    floors: 16,
    district: "Hudson Yards (哈德逊广场)",
    lat: 40.75382,
    lon: -74.00215,
    rad: 26,
  },
  {
    bin: 1000002,
    heroName: "Statue of Liberty",
    groupName: "Statue_of_Liberty",
    aliases: ["liberty", "自由女神", "自由女神像"],
    name: "Statue of Liberty",
    nameZh: "自由女神像",
    addr: "Liberty Island, New York Harbor",
    heightM: 93.0,
    year: 1886,
    style: 11,
    floors: 1,
    district: "New York Harbor (纽约港自由岛)",
    lat: 40.689249,
    lon: -74.044500,
    rad: 36,
  },
  {
    bin: 1081150,
    heroName: "St. Patrick's Cathedral",
    groupName: "St_Patricks_Cathedral",
    aliases: ["st. patrick's cathedral", "st patricks cathedral", "st patrick", "st_patricks_cathedral", "st_patricks", "圣帕特里克大教堂", "圣帕特里克"],
    name: "St. Patrick's Cathedral",
    nameZh: "圣帕特里克大教堂",
    addr: "5th Avenue (50th–51st Street)",
    heightM: 100.6,
    year: 1879,
    style: 12,
    floors: 4,
    district: "Midtown · Fifth Avenue (曼哈顿中城 · 第五大道)",
    lat: 40.758503,
    lon: -73.976130,
    rad: 52,
  },
  {
    bin: 1034194,
    heroName: "New York Public Library",
    groupName: "New_York_Public_Library",
    aliases: ["nypl", "new york public library", "new_york_public_library", "schwarzman building", "bryant park", "纽约公共图书馆", "布莱恩特公园"],
    name: "New York Public Library (Schwarzman Bldg)",
    nameZh: "纽约公共图书馆 · 布莱恩特公园",
    addr: "476 5th Avenue (40th–42nd Street)",
    heightM: 38.2,
    year: 1911,
    style: 11,
    floors: 4,
    district: "Midtown · Bryant Park (曼哈顿中城 · 布莱恩特公园)",
    lat: 40.753193,
    lon: -73.982221,
    rad: 62,
  },
  {
    bin: 1090825,
    heroName: "One Vanderbilt",
    groupName: "One_Vanderbilt",
    aliases: ["one vanderbilt", "one_vanderbilt", "vanderbilt", "summit one vanderbilt", "范德比尔特一号", "范德比尔特"],
    name: "One Vanderbilt",
    nameZh: "范德比尔特一号大楼",
    addr: "1 Vanderbilt Avenue (42nd St & Madison)",
    heightM: 427.0,
    year: 2020,
    style: 8,
    floors: 59,
    district: "Midtown East · Grand Central (曼哈顿中城东)",
    lat: 40.752973,
    lon: -73.978550,
    rad: 38,
  },
  {
    bin: 1090516,
    heroName: "Bethesda Terrace",
    groupName: "Bethesda_Terrace",
    aliases: [
      "bethesda terrace",
      "bethesda fountain",
      "bethesda",
      "bow bridge",
      "central park bethesda",
      "bethesda_terrace",
      "bethesda_fountain",
      "bow_bridge",
      "central_park_bethesda",
      "贝塞斯达露台",
      "贝塞斯达喷泉",
      "弓桥",
    ],
    name: "Bethesda Terrace, Fountain & Bow Bridge",
    nameZh: "中央公园 · 贝塞斯达露台与弓桥",
    addr: "Mid-Park at 72nd Street, Central Park",
    heightM: 16.5,
    year: 1864,
    style: 11,
    floors: 2,
    district: "Central Park (中央公园)",
    lat: 40.773856,
    lon: -73.971010,
    rad: 44,
  },
  // ---------- 12 NEW Phase-4 Hero Landmarks (29 Total!) ----------
  {
    bin: 1090180,
    heroName: "Central Park Tower",
    groupName: "Central_Park_Tower",
    aliases: ["central park tower", "central_park_tower", "217 w 57", "nordstrom tower", "billionaires row", "中央公园塔", "亿万富豪大道"],
    name: "Central Park Tower",
    nameZh: "中央公园塔 (西半球最高住宅)",
    addr: "217 West 57th Street",
    heightM: 472.4,
    year: 2020,
    style: 8,
    floors: 98,
    district: "Midtown · Billionaires' Row (亿万富豪大道)",
    lat: 40.766442,
    lon: -73.981062,
    rad: 52,
  },
  {
    bin: 1023728,
    heroName: "111 West 57th Street",
    groupName: "Steinway_Tower_111W57",
    aliases: ["111 west 57", "111 w 57", "steinway tower", "steinway_tower_111w57", "steinway_111w57", "斯坦威塔", "西57街111号"],
    name: "111 West 57th Street (Steinway Tower)",
    nameZh: "斯坦威塔 · 西57街111号",
    addr: "111 West 57th Street",
    heightM: 435.3,
    year: 2021,
    style: 10,
    floors: 84,
    district: "Midtown · Billionaires' Row (亿万富豪大道)",
    lat: 40.764957,
    lon: -73.977560,
    rad: 36,
  },
  {
    bin: 1088961,
    heroName: "30 Hudson Yards",
    groupName: "Hudson_Yards_30",
    aliases: ["30 hudson yards", "hudson_yards_30", "the edge", "edge sky deck", "哈德逊广场30号", "边缘观景台"],
    name: "30 Hudson Yards & The Edge",
    nameZh: "哈德逊广场 30 号 · The Edge 悬空观景台",
    addr: "30 Hudson Yards (33rd St & 10th Ave)",
    heightM: 387.1,
    year: 2019,
    style: 8,
    floors: 73,
    district: "Hudson Yards (哈德逊广场)",
    lat: 40.753949,
    lon: -74.000555,
    rad: 90,
  },
  {
    bin: 1087268,
    heroName: "Bank of America Tower",
    groupName: "Bank_of_America_Tower",
    aliases: ["bank of america tower", "bank_of_america_tower", "bofa", "bofa_tower", "one bryant park", "美国银行大厦", "布莱恩特公园一号"],
    name: "Bank of America Tower (One Bryant Park)",
    nameZh: "美国银行大厦 (布莱恩特公园一号)",
    addr: "1 Bryant Park (42nd St & 6th Ave)",
    heightM: 365.8,
    year: 2009,
    style: 8,
    floors: 55,
    district: "Midtown · Bryant Park (曼哈顿中城)",
    lat: 40.755566,
    lon: -73.984711,
    rad: 68,
  },
  {
    bin: 1025451,
    heroName: "Hearst Tower",
    groupName: "Hearst_Tower",
    aliases: ["hearst tower", "hearst_tower", "hearst", "300 w 57", "赫斯特大厦", "赫斯特塔"],
    name: "Hearst Tower",
    nameZh: "赫斯特大厦 (斜交网格地标)",
    addr: "300 West 57th Street (8th Ave)",
    heightM: 182.3,
    year: 2006,
    style: 9,
    floors: 46,
    district: "Midtown West · Columbus Circle (哥伦布圆环)",
    lat: 40.766569,
    lon: -73.983623,
    rad: 40,
  },
  {
    bin: 1085630,
    heroName: "MetLife Building",
    groupName: "MetLife_Building",
    aliases: ["metlife", "metlife building", "metlife_building", "pan am building", "200 park ave", "大都会人寿大厦", "泛美大厦"],
    name: "MetLife Building (200 Park Avenue)",
    nameZh: "大都会人寿大厦 (公园大道 200 号)",
    addr: "200 Park Avenue",
    heightM: 246.3,
    year: 1963,
    style: 6,
    floors: 59,
    district: "Midtown East · Grand Central (曼哈顿中城东)",
    lat: 40.753514,
    lon: -73.976658,
    rad: 60,
  },
  {
    bin: 1082908,
    heroName: "Madison Square Garden",
    groupName: "Madison_Square_Garden",
    aliases: ["madison square garden", "madison_square_garden", "msg", "penn station", "麦迪逊广场花园"],
    name: "Madison Square Garden",
    nameZh: "麦迪逊广场花园",
    addr: "4 Pennsylvania Plaza (33rd St & 7th Ave)",
    heightM: 46.0,
    year: 1968,
    style: 6,
    floors: 8,
    district: "Midtown West · Penn Station (宾夕法尼亚车站)",
    lat: 40.750456,
    lon: -73.993314,
    rad: 90,
  },
  {
    bin: 1088400,
    heroName: "Washington Square Arch",
    groupName: "Washington_Square_Arch",
    aliases: ["washington square arch", "washington_square_arch", "wash_sq_arch", "washington square park", "nyu", "华盛顿广场拱门", "华盛顿广场"],
    name: "Washington Square Arch & Fountain",
    nameZh: "华盛顿广场拱门与喷泉",
    addr: "Washington Square North (Foot of 5th Ave)",
    heightM: 23.5,
    year: 1892,
    style: 11,
    floors: 1,
    district: "Greenwich Village (格林威治村)",
    lat: 40.731238,
    lon: -73.997098,
    rad: 24,
  },
  {
    bin: 1083875,
    extraBins: [1083872],
    heroName: "United Nations Headquarters",
    groupName: "UN_Headquarters",
    aliases: ["un headquarters", "un_headquarters", "un_hq", "united nations", "un secretariat", "general assembly", "联合国总部", "联合国大厦"],
    name: "United Nations Headquarters",
    nameZh: "联合国总部 (秘书处大楼与大会堂)",
    addr: "405 East 42nd Street (1st Ave)",
    heightM: 156.3,
    year: 1952,
    style: 5,
    floors: 39,
    district: "Midtown East · Turtle Bay (东河沿岸)",
    lat: 40.748928,
    lon: -73.968101,
    rad: 95,
  },
  {
    bin: 1083810,
    heroName: "Metropolitan Museum of Art",
    groupName: "Metropolitan_Museum_of_Art",
    aliases: ["metropolitan museum", "metropolitan_museum_of_art", "met museum", "met_museum", "the met", "大都会艺术博物馆", "大都会博物馆"],
    name: "The Metropolitan Museum of Art",
    nameZh: "大都会艺术博物馆 (The Met)",
    addr: "1000 5th Avenue (80th–84th Street)",
    heightM: 31.0,
    year: 1880,
    style: 11,
    floors: 4,
    district: "Upper East Side · Museum Mile (上东区博物馆大道)",
    lat: 40.779489,
    lon: -73.963550,
    rad: 165,
  },
  {
    bin: 1001018,
    heroName: "40 Wall Street",
    groupName: "Wall_Street_40",
    aliases: ["40 wall street", "40 wall", "wall_street_40", "wall_40", "trump building", "华尔街40号"],
    name: "40 Wall Street (The Trump Building)",
    nameZh: "华尔街 40 号",
    addr: "40 Wall Street",
    heightM: 282.5,
    year: 1930,
    style: 4,
    floors: 71,
    district: "Lower Manhattan / Financial District (华尔街金融区)",
    lat: 40.707031,
    lon: -74.009797,
    rad: 40,
  },
  {
    bin: 1078981,
    heroName: "New York Stock Exchange",
    groupName: "New_York_Stock_Exchange",
    aliases: ["new york stock exchange", "new_york_stock_exchange", "nyse", "wall street", "11 wall street", "纽约证券交易所", "纽交所"],
    name: "New York Stock Exchange",
    nameZh: "纽约证券交易所 (NYSE)",
    addr: "11 Wall Street / 18 Broad Street",
    heightM: 44.5,
    year: 1903,
    style: 11,
    floors: 6,
    district: "Lower Manhattan / Financial District (华尔街金融区)",
    lat: 40.706925,
    lon: -74.011271,
    rad: 30,
  },
  // ---------- 60 NEW District-Guild Verified Hero Landmarks (89 Total!) ----------
  // District 1: FiDi / WTC Complex & Brookfield Waterfront
  {
    bin: 1088797,
    heroName: "3 World Trade Center",
    groupName: "WTC_3_175_Greenwich",
    aliases: ["3 wtc", "3wtc", "wtc3", "wtc 3", "175 greenwich", "3 world trade center", "wtc_3_175_greenwich", "世贸三号", "世贸中心三号大楼", "世贸中心三号"],
    name: "3 World Trade Center",
    nameZh: "世贸中心三号大楼",
    addr: "175 Greenwich Street",
    heightM: 328.9,
    year: 2018,
    style: 9,
    floors: 80,
    district: "Lower Manhattan · WTC / Brookfield (世贸中心 · 金融区)",
    lat: 40.710978,
    lon: -74.01166,
    rad: 48,
  },
  {
    bin: 1088795,
    heroName: "4 World Trade Center",
    groupName: "WTC_4_150_Greenwich",
    aliases: ["4 wtc", "4wtc", "wtc4", "wtc 4", "150 greenwich", "4 world trade center", "wtc_4_150_greenwich", "世贸四号", "世贸中心四号大楼", "世贸中心四号"],
    name: "4 World Trade Center",
    nameZh: "世贸中心四号大楼",
    addr: "150 Greenwich Street",
    heightM: 297.8,
    year: 2013,
    style: 8,
    floors: 72,
    district: "Lower Manhattan · WTC / Brookfield (世贸中心 · 金融区)",
    lat: 40.710316,
    lon: -74.011994,
    rad: 42,
  },
  {
    bin: 1086510,
    heroName: "7 World Trade Center",
    groupName: "WTC_7_250_Greenwich",
    aliases: ["7 wtc", "7wtc", "wtc7", "wtc 7", "250 greenwich", "7 world trade center", "wtc_7_250_greenwich", "世贸七号", "世贸中心七号大楼", "世贸中心七号"],
    name: "7 World Trade Center",
    nameZh: "世贸中心七号大楼",
    addr: "250 Greenwich Street",
    heightM: 226.5,
    year: 2006,
    style: 8,
    floors: 52,
    district: "Lower Manhattan · WTC / Brookfield (世贸中心 · 金融区)",
    lat: 40.713414,
    lon: -74.012075,
    rad: 40,
  },
  {
    bin: 1000059,
    heroName: "200 Vesey Street (3 World Financial Center)",
    groupName: "Brookfield_200_Vesey_3WFC",
    aliases: ["200 vesey", "200 vesey street", "3 wfc", "three world financial center", "american express tower", "brookfield place", "brookfield_200_vesey_3wfc", "布鲁克菲尔德广场", "布鲁克菲尔德", "世界金融中心三号"],
    name: "200 Vesey Street (3 World Financial Center)",
    nameZh: "布鲁克菲尔德广场 · 200 Vesey街",
    addr: "200 Vesey Street",
    heightM: 225.2,
    year: 1986,
    style: 7,
    floors: 51,
    district: "Lower Manhattan · WTC / Brookfield (世贸中心 · 金融区)",
    lat: 40.713577,
    lon: -74.014855,
    rad: 45,
  },
  {
    bin: 1000058,
    extraBins: [1087217, 1795028],
    heroName: "225 Liberty Street (2 WFC)",
    groupName: "Brookfield_225_Liberty_2WFC",
    aliases: [
      "225 liberty",
      "225 liberty street",
      "2 wfc",
      "two world financial center",
      "winter garden",
      "winter garden atrium",
      "liberty street pedestrian skybridge",
      "liberty skybridge",
      "brookfield place",
      "brookfield_225_liberty_2wfc",
      "brookfield_winter_garden_atrium",
      "brookfield_liberty_skybridge",
      "布鲁克菲尔德冬季花园",
      "冬季花园",
      "自由街玻璃天桥",
    ],
    name: "225 Liberty Street (2 WFC) & Winter Garden Atrium",
    nameZh: "布鲁克菲尔德广场 · 225 Liberty街与冬季花园",
    addr: "225 Liberty Street",
    heightM: 196.6,
    year: 1987,
    style: 7,
    floors: 44,
    district: "Lower Manhattan · WTC / Brookfield (世贸中心 · 金融区)",
    lat: 40.712333,
    lon: -74.015338,
    rad: 73,
  },
  {
    bin: 1000060,
    extraBins: [1000057],
    heroName: "250 Vesey Street (4 WFC)",
    groupName: "Brookfield_250_Vesey_4WFC",
    aliases: [
      "250 vesey",
      "250 vesey street",
      "200 liberty",
      "200 liberty street",
      "4 wfc",
      "1 wfc",
      "200 liberty street (1 wfc)",
      "brookfield place",
      "brookfield_250_vesey_4wfc",
      "brookfield_200_liberty_1wfc",
      "世界金融中心四号",
      "世界金融中心一号",
      "布鲁克菲尔德广场",
    ],
    name: "250 Vesey Street (4 WFC) & 200 Liberty Street (1 WFC)",
    nameZh: "布鲁克菲尔德广场 · 250 Vesey街与200 Liberty街",
    addr: "250 Vesey Street & 200 Liberty Street",
    heightM: 175.9,
    year: 1986,
    style: 7,
    floors: 40,
    district: "Lower Manhattan · WTC / Brookfield (世贸中心 · 金融区)",
    lat: 40.714001,
    lon: -74.015845,
    rad: 58,
  },
  // District 2: FiDi Historic Canyon & Bowling Green
  {
    bin: 1001007,
    heroName: "70 Pine Street",
    groupName: "Pine_Street_70",
    aliases: ["70 pine", "70 pine street", "aig building", "cities service building", "pine_street_70", "松树街70号", "松树街"],
    name: "70 Pine Street",
    nameZh: "松树街70号",
    addr: "70 Pine Street",
    heightM: 290.2,
    year: 1932,
    style: 4,
    floors: 66,
    district: "Lower Manhattan / Financial District (下城金融区)",
    lat: 40.706481,
    lon: -74.007723,
    rad: 40,
  },
  {
    bin: 1000830,
    heroName: "20 Exchange Place",
    groupName: "Exchange_Place_20",
    aliases: ["20 exchange", "20 exchange place", "city bank farmers trust", "exchange_place_20", "交易广场20号"],
    name: "20 Exchange Place",
    nameZh: "交易广场20号",
    addr: "20 Exchange Place",
    heightM: 225.9,
    year: 1931,
    style: 4,
    floors: 57,
    district: "Lower Manhattan / Financial District (下城金融区)",
    lat: 40.705473,
    lon: -74.009568,
    rad: 35,
  },
  {
    bin: 1001028,
    heroName: "Trinity Church",
    groupName: "Trinity_Church",
    aliases: ["trinity church", "trinity", "89 broadway", "trinity_church", "三一教堂"],
    name: "Trinity Church",
    nameZh: "三一教堂",
    addr: "89 Broadway",
    heightM: 85.6,
    year: 1846,
    style: 12,
    floors: 1,
    district: "Lower Manhattan / Financial District (下城金融区)",
    lat: 40.708034,
    lon: -74.01222,
    rad: 34,
  },
  {
    bin: 1001027,
    heroName: "140 Broadway & Noguchi Red Cube",
    groupName: "Broadway_140_Red_Cube",
    aliases: ["140 broadway", "red cube", "noguchi", "noguchi red cube", "isamu noguchi", "marine midland", "broadway_140_red_cube", "百老汇140号", "野口勇红立方", "红立方"],
    name: "140 Broadway & Noguchi Red Cube",
    nameZh: "百老汇140号与野口勇红立方",
    addr: "140 Broadway",
    heightM: 209.7,
    year: 1967,
    style: 5,
    floors: 51,
    district: "Lower Manhattan / Financial District (下城金融区)",
    lat: 40.708621,
    lon: -74.010021,
    rad: 33,
  },
  {
    bin: 1001021,
    heroName: "28 Liberty Street (One Chase Manhattan Plaza)",
    groupName: "Liberty_28_Chase_Plaza",
    aliases: ["28 liberty", "28 liberty street", "one chase manhattan plaza", "chase manhattan plaza", "fosun plaza", "liberty_28_chase_plaza", "自由街28号", "大通曼哈顿广场"],
    name: "28 Liberty Street (One Chase Manhattan Plaza)",
    nameZh: "自由街28号",
    addr: "28 Liberty Street",
    heightM: 247.8,
    year: 1961,
    style: 5,
    floors: 60,
    district: "Lower Manhattan / Financial District (下城金融区)",
    lat: 40.707858,
    lon: -74.008983,
    rad: 43,
  },
  {
    bin: 1000042,
    heroName: "Alexander Hamilton U.S. Custom House",
    groupName: "US_Custom_House",
    aliases: ["custom house", "us custom house", "u.s. custom house", "alexander hamilton", "1 bowling green", "bowling green", "national museum of the american indian", "us_custom_house", "美国海关大楼", "海关大楼"],
    name: "Alexander Hamilton U.S. Custom House",
    nameZh: "亚历山大·汉密尔顿美国海关大楼",
    addr: "1 Bowling Green",
    heightM: 39.8,
    year: 1907,
    style: 11,
    floors: 7,
    district: "Lower Manhattan / Financial District (下城金融区)",
    lat: 40.704052,
    lon: -74.013745,
    rad: 45,
  },
  // District 3: Civic Center, Tribeca & Downtown
  {
    bin: 1087485,
    heroName: "8 Spruce Street (New York by Gehry)",
    groupName: "Eight_Spruce_Street",
    aliases: ["8 spruce", "8 spruce street", "gehry", "frank gehry", "new york by gehry", "beekman tower", "eight_spruce_street", "盖里", "盖里大厦", "云杉街8号", "比克曼大厦"],
    name: "8 Spruce Street (New York by Gehry)",
    nameZh: "云杉街8号 · 盖里大厦",
    addr: "8 Spruce Street",
    heightM: 265.2,
    year: 2011,
    style: 10,
    floors: 76,
    district: "Lower Manhattan · Civic Center / Tribeca (市政中心 · 翠贝卡)",
    lat: 40.710907,
    lon: -74.005612,
    rad: 31,
  },
  {
    bin: 1088646,
    heroName: "56 Leonard Street (Jenga Tower)",
    groupName: "Fifty_Six_Leonard_Street",
    aliases: ["56 leonard", "56 leonard street", "jenga", "jenga tower", "tribeca", "fifty_six_leonard_street", "积木大厦", "叠叠乐大厦", "伦纳德街56号"],
    name: "56 Leonard Street (Jenga Tower)",
    nameZh: "伦纳德街56号 · 积木大厦",
    addr: "56 Leonard Street",
    heightM: 250.2,
    year: 2017,
    style: 8,
    floors: 57,
    district: "Lower Manhattan · Civic Center / Tribeca (市政中心 · 翠贝卡)",
    lat: 40.717657,
    lon: -74.0063,
    rad: 23,
  },
  {
    bin: 1089428,
    heroName: "30 Park Place (Four Seasons Downtown)",
    groupName: "Thirty_Park_Place",
    aliases: ["30 park place", "four seasons", "four seasons downtown", "99 church", "thirty_park_place", "公园广场30号", "四季酒店大厦", "四季酒店"],
    name: "30 Park Place (Four Seasons Downtown)",
    nameZh: "公园广场30号 · 四季酒店大厦",
    addr: "30 Park Place",
    heightM: 282.2,
    year: 2016,
    style: 10,
    floors: 82,
    district: "Lower Manhattan · Civic Center / Tribeca (市政中心 · 翠贝卡)",
    lat: 40.712838,
    lon: -74.009152,
    rad: 24,
  },
  {
    bin: 1090832,
    heroName: "125 Greenwich Street",
    groupName: "One_Twenty_Five_Greenwich",
    aliases: ["125 greenwich", "125 greenwich street", "one_twenty_five_greenwich", "格林威治街125号"],
    name: "125 Greenwich Street",
    nameZh: "格林威治街125号",
    addr: "125 Greenwich Street",
    heightM: 278.0,
    year: 2020,
    style: 8,
    floors: 88,
    district: "Lower Manhattan · Civic Center / Tribeca (市政中心 · 翠贝卡)",
    lat: 40.709109,
    lon: -74.012769,
    rad: 20,
  },
  {
    bin: 1001394,
    extraBins: [1089759],
    heroName: "Manhattan Municipal Building",
    groupName: "Manhattan_Municipal_Building",
    aliases: ["municipal building", "manhattan municipal building", "1 centre street", "civic fame", "manhattan_municipal_building", "曼哈顿市政大楼", "市政大楼"],
    name: "Manhattan Municipal Building",
    nameZh: "曼哈顿市政大楼",
    addr: "1 Centre Street",
    heightM: 176.8,
    year: 1914,
    style: 11,
    floors: 40,
    district: "Lower Manhattan · Civic Center / Tribeca (市政中心 · 翠贝卡)",
    lat: 40.712968,
    lon: -74.003634,
    rad: 59,
  },
  {
    bin: 1085517,
    extraBins: [1079147],
    heroName: "33 Thomas Street (AT&T Long Lines)",
    groupName: "Thirty_Three_Thomas_Street",
    aliases: [
      "33 thomas",
      "33 thomas street",
      "at&t long lines",
      "long lines building",
      "titanpointe",
      "city hall",
      "new york city hall",
      "nyc city hall",
      "thirty_three_thomas_street",
      "new_york_city_hall",
      "托马斯街33号",
      "无窗大楼",
      "纽约市政厅",
      "市政厅",
    ],
    name: "33 Thomas Street (AT&T Long Lines) & New York City Hall",
    nameZh: "托马斯街33号与纽约市政厅",
    addr: "33 Thomas Street & City Hall Park",
    heightM: 167.5,
    year: 1974,
    style: 6,
    floors: 29,
    district: "Lower Manhattan · Civic Center / Tribeca (市政中心 · 翠贝卡)",
    lat: 40.716531,
    lon: -74.005892,
    rad: 32,
  },
  // District 4: Hudson Yards & Manhattan West
  {
    bin: 1089323,
    heroName: "10 Hudson Yards",
    groupName: "Hudson_Yards_10",
    aliases: ["10 hudson yards", "10hy", "coach tower", "501 west 30th", "hudson_yards_10", "哈德逊广场10号"],
    name: "10 Hudson Yards",
    nameZh: "哈德逊广场10号",
    addr: "501 West 30th Street",
    heightM: 267.7,
    year: 2016,
    style: 8,
    floors: 52,
    district: "Hudson Yards · Manhattan West (哈德逊广场 · 曼哈顿西区)",
    lat: 40.752686,
    lon: -74.001525,
    rad: 45,
  },
  {
    bin: 1089411,
    heroName: "15 Hudson Yards & The Shed",
    groupName: "Hudson_Yards_15_And_The_Shed",
    aliases: ["15 hudson yards", "15hy", "the shed", "shed", "553 west 30th", "hudson_yards_15_and_the_shed", "哈德逊广场15号", "the shed艺术中心"],
    name: "15 Hudson Yards & The Shed",
    nameZh: "哈德逊广场15号与The Shed艺术中心",
    addr: "553 West 30th Street",
    heightM: 278.6,
    year: 2019,
    style: 8,
    floors: 70,
    district: "Hudson Yards · Manhattan West (哈德逊广场 · 曼哈顿西区)",
    lat: 40.753341,
    lon: -74.002784,
    rad: 57,
  },
  {
    bin: 1091590,
    heroName: "35 Hudson Yards",
    groupName: "Hudson_Yards_35",
    aliases: ["35 hudson yards", "35hy", "equinox hotel", "hudson_yards_35", "哈德逊广场35号"],
    name: "35 Hudson Yards",
    nameZh: "哈德逊广场35号",
    addr: "35 Hudson Yards",
    heightM: 307.5,
    year: 2019,
    style: 10,
    floors: 72,
    district: "Hudson Yards · Manhattan West (哈德逊广场 · 曼哈顿西区)",
    lat: 40.754644,
    lon: -74.002258,
    rad: 30,
  },
  {
    bin: 1090274,
    heroName: "50 Hudson Yards",
    groupName: "Hudson_Yards_50",
    aliases: ["50 hudson yards", "50hy", "blackrock", "427 10th ave", "hudson_yards_50", "哈德逊广场50号", "贝莱德"],
    name: "50 Hudson Yards",
    nameZh: "哈德逊广场50号",
    addr: "427 10th Avenue",
    heightM: 308.2,
    year: 2022,
    style: 10,
    floors: 58,
    district: "Hudson Yards · Manhattan West (哈德逊广场 · 曼哈顿西区)",
    lat: 40.75453,
    lon: -74.000108,
    rad: 47,
  },
  {
    bin: 1090122,
    heroName: "The Spiral (66 Hudson Boulevard)",
    groupName: "The_Spiral_66_Hudson_Blvd",
    aliases: ["the spiral", "spiral", "66 hudson boulevard", "66 hudson blvd", "bjarke ingels", "the_spiral_66_hudson_blvd", "螺旋大厦", "哈德逊大道66号"],
    name: "The Spiral (66 Hudson Boulevard)",
    nameZh: "螺旋大厦 (哈德逊大道66号)",
    addr: "66 Hudson Boulevard",
    heightM: 314.3,
    year: 2022,
    style: 8,
    floors: 66,
    district: "Hudson Yards · Manhattan West (哈德逊广场 · 曼哈顿西区)",
    lat: 40.755238,
    lon: -73.999527,
    rad: 48,
  },
  {
    bin: 1089972,
    extraBins: [1089694],
    heroName: "One Manhattan West",
    groupName: "One_Manhattan_West",
    aliases: [
      "manhattan west",
      "one manhattan west",
      "two manhattan west",
      "1 manhattan west",
      "2 manhattan west",
      "one_manhattan_west",
      "two_manhattan_west",
      "曼哈顿西区",
      "曼哈顿西区一号",
      "曼哈顿西区二号",
    ],
    name: "One Manhattan West & Two Manhattan West",
    nameZh: "曼哈顿西区一号与二号大楼",
    addr: "395 9th Avenue & 375 9th Avenue",
    heightM: 303.3,
    year: 2019,
    style: 8,
    floors: 67,
    district: "Hudson Yards · Manhattan West (哈德逊广场 · 曼哈顿西区)",
    lat: 40.752728,
    lon: -73.997676,
    rad: 35,
  },
  // District 5: Midtown West, 8th Ave, Penn Station & High Line
  {
    bin: 1087186,
    heroName: "The New York Times Building",
    groupName: "New_York_Times_Building",
    aliases: ["new york times", "new york times building", "nytimes", "620 8th ave", "renzo piano", "new_york_times_building", "纽约时报", "纽约时报大厦"],
    name: "The New York Times Building",
    nameZh: "纽约时报大厦",
    addr: "620 8th Avenue",
    heightM: 318.8,
    year: 2007,
    style: 10,
    floors: 52,
    district: "Midtown West · Penn Station / High Line (曼哈顿中城西)",
    lat: 40.755922,
    lon: -73.989691,
    rad: 61,
  },
  {
    bin: 1084820,
    heroName: "Moynihan Train Hall (James A. Farley Building)",
    groupName: "Moynihan_Train_Hall_Farley",
    aliases: ["moynihan", "moynihan train hall", "farley", "farley building", "james a. farley", "moynihan_train_hall_farley", "莫伊尼汉车站", "莫伊尼汉", "法利大楼", "宾州车站"],
    name: "Moynihan Train Hall (James A. Farley Building)",
    nameZh: "莫伊尼汉车站大厅 (法利大楼)",
    addr: "421 8th Avenue",
    heightM: 35.0,
    year: 1914,
    style: 11,
    floors: 5,
    district: "Midtown West · Penn Station / High Line (曼哈顿中城西)",
    lat: 40.751542,
    lon: -73.995891,
    rad: 115,
  },
  {
    bin: 1076203,
    heroName: "One Worldwide Plaza",
    groupName: "One_Worldwide_Plaza",
    aliases: ["worldwide plaza", "one worldwide plaza", "825 8th ave", "one_worldwide_plaza", "环球广场", "环球广场一号"],
    name: "One Worldwide Plaza",
    nameZh: "环球广场一号",
    addr: "825 8th Avenue",
    heightM: 237.1,
    year: 1989,
    style: 7,
    floors: 49,
    district: "Midtown West · Penn Station / High Line (曼哈顿中城西)",
    lat: 40.762243,
    lon: -73.986952,
    rad: 45,
  },
  {
    bin: 1089412,
    heroName: "55 Hudson Yards",
    groupName: "55_Hudson_Yards",
    aliases: ["55 hudson yards", "55hy", "550 west 34th", "55_hudson_yards", "哈德逊广场55号"],
    name: "55 Hudson Yards",
    nameZh: "哈德逊广场55号",
    addr: "550 West 34th Street",
    heightM: 237.7,
    year: 2018,
    style: 5,
    floors: 51,
    district: "Midtown West · Penn Station / High Line (曼哈顿中城西)",
    lat: 40.755225,
    lon: -74.001776,
    rad: 35,
  },
  {
    bin: 0,
    heroName: "The High Line Elevated Park",
    groupName: "High_Line_Elevated_Park",
    aliases: ["high line", "the high line", "highline", "high line park", "high_line_elevated_park", "高线公园", "高线"],
    name: "The High Line Elevated Park",
    nameZh: "高线公园",
    addr: "Gansevoort Street to West 34th Street",
    heightM: 9.1,
    year: 2009,
    style: 13,
    floors: 1,
    district: "Midtown West · Chelsea / High Line (切尔西 · 高线公园)",
    lat: 40.754213,
    lon: -74.005558,
    rad: 95,
  },
  {
    bin: 1014387,
    heroName: "One Penn Plaza (PENN 1)",
    groupName: "One_Penn_Plaza",
    aliases: ["one penn plaza", "penn 1", "1 penn plaza", "250 west 34th", "one_penn_plaza", "宾夕法尼亚广场一号", "宾州广场一号"],
    name: "One Penn Plaza (PENN 1)",
    nameZh: "宾夕法尼亚广场一号",
    addr: "250 West 34th Street",
    heightM: 228.6,
    year: 1972,
    style: 5,
    floors: 57,
    district: "Midtown West · Penn Station / High Line (曼哈顿中城西)",
    lat: 40.751192,
    lon: -73.992183,
    rad: 69,
  },
  // District 6: Bryant Park, 42nd St & Madison Square South
  {
    bin: 1034196,
    heroName: "W.R. Grace Building",
    groupName: "W_R_Grace_Building",
    aliases: ["grace building", "w.r. grace", "wr grace", "1114 6th ave", "1114 avenue of the americas", "w_r_grace_building", "格雷斯大厦", "格雷斯"],
    name: "W.R. Grace Building",
    nameZh: "格雷斯大厦",
    addr: "1114 Avenue of the Americas",
    heightM: 192.0,
    year: 1974,
    style: 6,
    floors: 48,
    district: "Midtown · Bryant Park / Madison Square (布莱恩特公园 · 麦迪逊广场)",
    lat: 40.754689,
    lon: -73.982666,
    rad: 38,
  },
  {
    bin: 1080745,
    heroName: "American Radiator Building",
    groupName: "American_Radiator_Building",
    aliases: ["american radiator", "american radiator building", "bryant park hotel", "40 west 40th", "american_radiator_building", "美国散热器大厦", "散热器大厦"],
    name: "American Radiator Building",
    nameZh: "美国散热器大厦",
    addr: "40 West 40th Street",
    heightM: 103.0,
    year: 1924,
    style: 4,
    floors: 23,
    district: "Midtown · Bryant Park / Madison Square (布莱恩特公园 · 麦迪逊广场)",
    lat: 40.752786,
    lon: -73.9838,
    rad: 18,
  },
  {
    bin: 1016741,
    heroName: "Metropolitan Life Insurance Company Tower",
    groupName: "Met_Life_Tower",
    aliases: ["met life tower", "metlife tower", "metropolitan life tower", "1 madison avenue", "met_life_tower", "大都会人寿钟楼", "大都会钟楼"],
    name: "Metropolitan Life Insurance Company Tower",
    nameZh: "大都会人寿钟楼",
    addr: "1 Madison Avenue",
    heightM: 213.4,
    year: 1909,
    style: 11,
    floors: 50,
    district: "Midtown · Bryant Park / Madison Square (布莱恩特公园 · 麦迪逊广场)",
    lat: 40.741276,
    lon: -73.987358,
    rad: 18,
  },
  {
    bin: 1016880,
    heroName: "New York Life Building",
    groupName: "New_York_Life_Building",
    aliases: ["new york life", "new york life building", "51 madison", "51 madison avenue", "new_york_life_building", "纽约人寿大厦", "纽约人寿"],
    name: "New York Life Building",
    nameZh: "纽约人寿大厦",
    addr: "51 Madison Avenue",
    heightM: 187.5,
    year: 1928,
    style: 4,
    floors: 40,
    district: "Midtown · Bryant Park / Madison Square (布莱恩特公园 · 麦迪逊广场)",
    lat: 40.742754,
    lon: -73.985584,
    rad: 63,
  },
  {
    bin: 1087769,
    heroName: "One Madison",
    groupName: "One_Madison",
    aliases: ["one madison", "one madison park", "23 east 22nd", "one_madison", "麦迪逊一号"],
    name: "One Madison",
    nameZh: "麦迪逊一号",
    addr: "23 East 22nd Street",
    heightM: 189.3,
    year: 2013,
    style: 8,
    floors: 50,
    district: "Midtown · Bryant Park / Madison Square (布莱恩特公园 · 麦迪逊广场)",
    lat: 40.740518,
    lon: -73.988108,
    rad: 31,
  },
  {
    bin: 1036152,
    extraBins: [1037546],
    heroName: "Chanin Building",
    groupName: "Chanin_Building",
    aliases: [
      "chanin",
      "chanin building",
      "daily news",
      "daily news building",
      "122 east 42nd",
      "220 east 42nd",
      "chanin_building",
      "daily_news_building",
      "查宁大厦",
      "每日新闻大厦",
    ],
    name: "Chanin Building & Daily News Building",
    nameZh: "查宁大厦与每日新闻大厦",
    addr: "122 East 42nd Street & 220 East 42nd Street",
    heightM: 197.8,
    year: 1929,
    style: 4,
    floors: 56,
    district: "Midtown · Bryant Park / Madison Square (布莱恩特公园 · 麦迪逊广场)",
    lat: 40.751219,
    lon: -73.976687,
    rad: 36,
  },
  // District 7: Park Avenue Corridor & Midtown East
  {
    bin: 1091010,
    heroName: "270 Park Avenue (JPMorgan Chase HQ)",
    groupName: "Park_270_JPMorgan_HQ",
    aliases: ["270 park", "270 park avenue", "jpmorgan", "jp morgan", "jpmorgan chase", "chase hq", "park_270_jpmorgan_hq", "摩根大通", "摩根大通总部", "公园大道270号"],
    name: "270 Park Avenue (JPMorgan Chase HQ)",
    nameZh: "公园大道270号 (摩根大通新总部)",
    addr: "270 Park Avenue",
    heightM: 423.1,
    year: 2025,
    style: 9,
    floors: 60,
    district: "Midtown East · Park Avenue (曼哈顿中城东 · 公园大道)",
    lat: 40.755997,
    lon: -73.975982,
    rad: 58,
  },
  {
    bin: 1036465,
    heroName: "Seagram Building",
    groupName: "Seagram_Building",
    aliases: ["seagram", "seagram building", "375 park", "375 park avenue", "mies van der rohe", "seagram_building", "西格拉姆", "西格拉姆大厦"],
    name: "Seagram Building",
    nameZh: "西格拉姆大厦",
    addr: "375 Park Avenue",
    heightM: 157.0,
    year: 1958,
    style: 5,
    floors: 38,
    district: "Midtown East · Park Avenue (曼哈顿中城东 · 公园大道)",
    lat: 40.758387,
    lon: -73.971977,
    rad: 45,
  },
  {
    bin: 1035732,
    heroName: "Lever House",
    groupName: "Lever_House",
    aliases: ["lever house", "lever", "390 park", "390 park avenue", "lever_house", "利华大厦", "利华大楼"],
    name: "Lever House",
    nameZh: "利华大厦",
    addr: "390 Park Avenue",
    heightM: 93.6,
    year: 1952,
    style: 5,
    floors: 21,
    district: "Midtown East · Park Avenue (曼哈顿中城东 · 公园大道)",
    lat: 40.759603,
    lon: -73.972877,
    rad: 38,
  },
  {
    bin: 1036505,
    heroName: "425 Park Avenue",
    groupName: "Park_425_Avenue",
    aliases: ["425 park", "425 park avenue", "norman foster", "park_425_avenue", "公园大道425号"],
    name: "425 Park Avenue",
    nameZh: "公园大道425号",
    addr: "425 Park Avenue",
    heightM: 272.2,
    year: 2022,
    style: 9,
    floors: 47,
    district: "Midtown East · Park Avenue (曼哈顿中城东 · 公园大道)",
    lat: 40.760439,
    lon: -73.971035,
    rad: 35,
  },
  {
    bin: 1036185,
    heroName: "Helmsley Building",
    groupName: "Helmsley_Building",
    aliases: ["helmsley", "helmsley building", "230 park", "230 park avenue", "new york central building", "helmsley_building", "赫尔姆斯利", "赫尔姆斯利大厦"],
    name: "Helmsley Building",
    nameZh: "赫尔姆斯利大厦",
    addr: "230 Park Avenue",
    heightM: 172.2,
    year: 1929,
    style: 11,
    floors: 35,
    district: "Midtown East · Park Avenue (曼哈顿中城东 · 公园大道)",
    lat: 40.754399,
    lon: -73.976104,
    rad: 55,
  },
  {
    bin: 1084771,
    extraBins: [1036450],
    heroName: "Waldorf Astoria New York",
    groupName: "Waldorf_Astoria_New_York",
    aliases: [
      "waldorf",
      "waldorf astoria",
      "301 park",
      "st. bartholomew's church",
      "st bartholomews church",
      "st bartholomew",
      "st bart",
      "st barts",
      "325 park",
      "waldorf_astoria_new_york",
      "st_bartholomews_church",
      "华尔道夫",
      "华尔道夫酒店",
      "圣巴塞洛缪教堂",
    ],
    name: "Waldorf Astoria New York & St. Bartholomew's Church",
    nameZh: "华尔道夫酒店与圣巴塞洛缪教堂",
    addr: "301 Park Avenue & 325 Park Avenue",
    heightM: 190.5,
    year: 1931,
    style: 4,
    floors: 47,
    district: "Midtown East · Park Avenue (曼哈顿中城东 · 公园大道)",
    lat: 40.756511,
    lon: -73.973347,
    rad: 64,
  },
  // District 8: Midtown East, Plaza District & Radio City
  {
    bin: 1035769,
    heroName: "550 Madison Avenue (AT&T / Sony Building)",
    groupName: "Madison_550_ATT_Sony",
    aliases: ["550 madison", "550 madison avenue", "at&t building", "att building", "sony building", "sony tower", "philip johnson", "chippendale", "madison_550_att_sony", "麦迪逊大道550号", "索尼大厦"],
    name: "550 Madison Avenue (AT&T / Sony Building)",
    nameZh: "麦迪逊大道550号",
    addr: "550 Madison Avenue",
    heightM: 197.2,
    year: 1984,
    style: 7,
    floors: 37,
    district: "Midtown East · 5th & Madison Ave (曼哈顿中城东)",
    lat: 40.761479,
    lon: -73.973499,
    rad: 36,
  },
  {
    bin: 1038549,
    extraBins: [1085111],
    heroName: "Lipstick Building (885 Third Avenue)",
    groupName: "Lipstick_Building_885_Third",
    aliases: ["lipstick", "lipstick building", "885 third", "885 3rd", "885 third avenue", "lipstick_building_885_third", "口红大厦", "第三大道885号"],
    name: "Lipstick Building (885 Third Avenue)",
    nameZh: "口红大厦 (第三大道885号)",
    addr: "885 Third Avenue",
    heightM: 138.1,
    year: 1986,
    style: 7,
    floors: 34,
    district: "Midtown East · 5th & Madison Ave (曼哈顿中城东)",
    lat: 40.757898,
    lon: -73.968844,
    rad: 34,
  },
  {
    bin: 1036459,
    heroName: "General Electric Building (570 Lexington Ave)",
    groupName: "GE_Building_570_Lexington",
    aliases: ["ge building", "general electric building", "570 lexington", "570 lex", "rca victor", "ge_building_570_lexington", "通用电气大厦", "莱克星顿大道570号"],
    name: "General Electric Building (570 Lexington Ave)",
    nameZh: "通用电气大厦 (莱克星顿大道570号)",
    addr: "570 Lexington Avenue",
    heightM: 195.1,
    year: 1931,
    style: 4,
    floors: 50,
    district: "Midtown East · 5th & Madison Ave (曼哈顿中城东)",
    lat: 40.757092,
    lon: -73.972451,
    rad: 30,
  },
  {
    bin: 1036082,
    heroName: "General Motors Building (767 Fifth Ave)",
    groupName: "General_Motors_Building",
    aliases: [
      "gm building",
      "general motors",
      "general motors building",
      "767 fifth",
      "767 5th",
      "apple cube",
      "apple fifth avenue",
      "apple fifth avenue glass cube",
      "apple glass cube",
      "apple store",
      "general_motors_building",
      "apple_fifth_avenue_glass_cube",
      "通用汽车大厦",
      "苹果立方体",
      "苹果玻璃立方",
      "第五大道苹果",
      "苹果旗舰店",
    ],
    name: "General Motors Building & Apple Fifth Avenue Glass Cube",
    nameZh: "通用汽车大厦与第五大道苹果玻璃立方",
    addr: "767 Fifth Avenue",
    heightM: 214.9,
    year: 1968,
    style: 6,
    floors: 50,
    district: "Midtown East · 5th & Madison Ave (曼哈顿中城东)",
    lat: 40.763548,
    lon: -73.972269,
    rad: 52,
  },
  {
    bin: 1035071,
    heroName: "Solow Building (9 West 57th Street)",
    groupName: "Solow_Building_9_W_57th",
    aliases: ["solow", "solow building", "9 west 57", "9 w 57", "9 west 57th", "solow_building_9_w_57th", "索洛大厦", "索洛", "西57街9号"],
    name: "Solow Building",
    nameZh: "索洛大厦",
    addr: "9 West 57th Street",
    heightM: 210.0,
    year: 1974,
    style: 5,
    floors: 50,
    district: "Midtown East · 5th & Madison Ave (曼哈顿中城东)",
    lat: 40.763836,
    lon: -73.974936,
    rad: 42,
  },
  {
    bin: 1083862,
    extraBins: [1035404],
    heroName: "Radio City Music Hall",
    groupName: "Radio_City_Music_Hall",
    aliases: [
      "radio city",
      "radio city music hall",
      "1260 6th",
      "383 madison",
      "383 madison avenue",
      "radio_city_music_hall",
      "madison_383_som",
      "无线电城",
      "无线电城音乐厅",
      "麦迪逊大道383号",
    ],
    name: "Radio City Music Hall & 383 Madison Avenue",
    nameZh: "无线电城音乐厅与麦迪逊大道383号",
    addr: "1260 Avenue of the Americas & 383 Madison Avenue",
    heightM: 230.1,
    year: 1932,
    style: 4,
    floors: 47,
    district: "Midtown East · 5th & Madison Ave (曼哈顿中城东)",
    lat: 40.759826,
    lon: -73.979276,
    rad: 42,
  },
  // District 9: Billionaires' Row, Central Park South & Columbus Circle
  {
    bin: 1088565,
    heroName: "One57",
    groupName: "One57_157W57",
    aliases: ["one57", "one 57", "157 west 57", "157 w 57", "park hyatt", "one57_157w57", "one57摩天公寓", "亿万富豪大道"],
    name: "One57",
    nameZh: "One57 摩天公寓",
    addr: "157 West 57th Street",
    heightM: 306.0,
    year: 2014,
    style: 8,
    floors: 75,
    district: "Midtown · Billionaires' Row / CPS (亿万富豪大道 · 中央公园南)",
    lat: 40.765515,
    lon: -73.979016,
    rad: 38,
  },
  {
    bin: 1090777,
    heroName: "53W53 (MoMA Expansion Tower)",
    groupName: "MoMA_Tower_53W53",
    aliases: ["53w53", "53 w 53", "53 west 53", "moma tower", "moma", "jean nouvel", "torre verre", "moma_tower_53w53", "西53街53号", "现代艺术博物馆"],
    name: "53W53 (MoMA Expansion Tower)",
    nameZh: "西53街53号 (MoMA扩建大厦)",
    addr: "53 West 53rd Street",
    heightM: 320.0,
    year: 2019,
    style: 9,
    floors: 77,
    district: "Midtown · Billionaires' Row / CPS (亿万富豪大道 · 中央公园南)",
    lat: 40.761825,
    lon: -73.978162,
    rad: 34,
  },
  {
    bin: 1090184,
    heroName: "220 Central Park South",
    groupName: "Central_Park_South_220",
    aliases: ["220 cps", "220 central park south", "central_park_south_220", "中央公园南220号"],
    name: "220 Central Park South",
    nameZh: "中央公园南220号",
    addr: "220 Central Park South",
    heightM: 290.2,
    year: 2019,
    style: 10,
    floors: 70,
    district: "Midtown · Billionaires' Row / CPS (亿万富豪大道 · 中央公园南)",
    lat: 40.766971,
    lon: -73.980564,
    rad: 42,
  },
  {
    bin: 1026318,
    heroName: "Deutsche Bank Center (Time Warner Center)",
    groupName: "Deutsche_Bank_Center",
    aliases: ["deutsche bank center", "time warner center", "time warner", "columbus circle", "10 columbus circle", "deutsche_bank_center", "德意志银行中心", "时代华纳中心", "哥伦布圆环"],
    name: "Deutsche Bank Center (Time Warner Center)",
    nameZh: "德意志银行中心 (哥伦布圆环)",
    addr: "10 Columbus Circle",
    heightM: 228.6,
    year: 2004,
    style: 8,
    floors: 55,
    district: "Midtown · Billionaires' Row / CPS (亿万富豪大道 · 中央公园南)",
    lat: 40.768476,
    lon: -73.983098,
    rad: 90,
  },
  {
    bin: 1035253,
    heroName: "The Plaza Hotel",
    groupName: "The_Plaza_Hotel",
    aliases: ["plaza hotel", "the plaza", "the plaza hotel", "768 fifth", "grand army plaza", "the_plaza_hotel", "广场饭店", "纽约广场酒店", "广场酒店"],
    name: "The Plaza Hotel",
    nameZh: "纽约广场酒店",
    addr: "768 Fifth Avenue",
    heightM: 85.0,
    year: 1907,
    style: 11,
    floors: 20,
    district: "Midtown · Billionaires' Row / CPS (亿万富豪大道 · 中央公园南)",
    lat: 40.764456,
    lon: -73.974449,
    rad: 50,
  },
  {
    bin: 1076177,
    extraBins: [1084455],
    heroName: "CitySpire Center",
    groupName: "CitySpire_Center",
    aliases: [
      "cityspire",
      "cityspire center",
      "carnegie hall",
      "carnegie hall tower",
      "150 west 56",
      "152 west 57",
      "cityspire_center",
      "carnegie_hall_tower",
      "城市尖塔中心",
      "卡内基音乐厅大厦",
      "卡内基音乐厅",
    ],
    name: "CitySpire Center & Carnegie Hall Tower",
    nameZh: "城市尖塔中心与卡内基音乐厅大厦",
    addr: "150 West 56th Street & 152 West 57th Street",
    heightM: 248.1,
    year: 1987,
    style: 7,
    floors: 75,
    district: "Midtown · Billionaires' Row / CPS (亿万富豪大道 · 中央公园南)",
    lat: 40.764244,
    lon: -73.979745,
    rad: 42,
  },
  // District 10: UES, Central Park West, Lincoln Center & Uptown Cultural Icons
  {
    bin: 1046946,
    heroName: "Solomon R. Guggenheim Museum",
    groupName: "Solomon_R_Guggenheim_Museum",
    aliases: ["guggenheim", "guggenheim museum", "solomon r. guggenheim", "1071 fifth", "frank lloyd wright", "solomon_r_guggenheim_museum", "古根海姆", "古根海姆博物馆"],
    name: "Solomon R. Guggenheim Museum",
    nameZh: "古根海姆博物馆",
    addr: "1071 Fifth Avenue",
    heightM: 41.6,
    year: 1959,
    style: 6,
    floors: 6,
    district: "Upper East Side · Museum Mile (上东区博物馆大道)",
    lat: 40.783004,
    lon: -73.958892,
    rad: 32,
  },
  {
    bin: 1028714,
    heroName: "The San Remo",
    groupName: "The_San_Remo",
    aliases: ["san remo", "the san remo", "145 central park west", "145 cpw", "the_san_remo", "圣雷莫", "圣雷莫双塔公寓", "圣雷莫公寓"],
    name: "The San Remo",
    nameZh: "圣雷莫双塔公寓",
    addr: "145 Central Park West",
    heightM: 122.0,
    year: 1930,
    style: 3,
    floors: 27,
    district: "Upper West Side · Central Park West (上西区 · 中央公园西)",
    lat: 40.778008,
    lon: -73.975134,
    rad: 36,
  },
  {
    bin: 1028637,
    extraBins: [1031141],
    heroName: "The Dakota",
    groupName: "The_Dakota",
    aliases: [
      "dakota",
      "the dakota",
      "beresford",
      "the beresford",
      "1 west 72",
      "211 central park west",
      "the_dakota",
      "the_beresford",
      "达科他",
      "达科他公寓",
      "贝雷斯福德",
      "贝雷斯福德公寓",
    ],
    name: "The Dakota & The Beresford",
    nameZh: "达科他公寓与贝雷斯福德公寓",
    addr: "1 West 72nd Street & 211 Central Park West",
    heightM: 95.0,
    year: 1884,
    style: 3,
    floors: 22,
    district: "Upper West Side · Central Park West (上西区 · 中央公园西)",
    lat: 40.776784,
    lon: -73.976151,
    rad: 42,
  },
  {
    bin: 1031607,
    extraBins: [1083846, 1090575],
    heroName: "The Eldorado",
    groupName: "The_Eldorado",
    aliases: [
      "eldorado",
      "the eldorado",
      "amnh",
      "american museum of natural history",
      "natural history museum",
      "rose center",
      "amnh rose center for earth and space",
      "hayden planetarium",
      "300 central park west",
      "200 central park west",
      "the_eldorado",
      "american_museum_of_natural_history",
      "amnh_rose_center",
      "黄金国公寓",
      "美国自然历史博物馆",
      "自然历史博物馆",
      "罗斯中心",
      "海登天文馆",
    ],
    name: "The Eldorado & American Museum of Natural History",
    nameZh: "黄金国公寓与美国自然历史博物馆",
    addr: "300 Central Park West & 200 Central Park West",
    heightM: 106.0,
    year: 1931,
    style: 3,
    floors: 30,
    district: "Upper West Side · Central Park West (上西区 · 中央公园西)",
    lat: 40.788353,
    lon: -73.967675,
    rad: 42,
  },
  {
    bin: 1081022,
    extraBins: [1081023, 1028831],
    heroName: "Lincoln Center for the Performing Arts",
    groupName: "Lincoln_Center_Plaza",
    aliases: [
      "lincoln center",
      "lincoln center plaza",
      "met opera",
      "metropolitan opera",
      "david geffen hall",
      "david h. koch theater",
      "revson fountain",
      "lincoln_center_plaza",
      "林肯中心",
      "林肯表演艺术中心",
      "大都会歌剧院",
    ],
    name: "Lincoln Center for the Performing Arts",
    nameZh: "林肯表演艺术中心",
    addr: "10 Lincoln Center Plaza",
    heightM: 37.7,
    year: 1966,
    style: 11,
    floors: 5,
    district: "Upper West Side · Lincoln Center (上西区 · 林肯中心)",
    lat: 40.772853,
    lon: -73.984718,
    rad: 110,
  },
  {
    bin: 1082706,
    extraBins: [1089329, 1089652, 1084472],
    heroName: "Cathedral of St. John the Divine",
    groupName: "Cathedral_of_St_John_the_Divine",
    aliases: [
      "st john",
      "st. john",
      "st john the divine",
      "cathedral of st. john the divine",
      "columbia",
      "columbia university",
      "low library",
      "low memorial library",
      "columbia university low memorial library",
      "cathedral_of_st_john_the_divine",
      "columbia_low_memorial_library",
      "圣约翰大教堂",
      "哥伦比亚大学",
      "洛氏图书馆",
    ],
    name: "Cathedral of St. John the Divine & Columbia Low Memorial Library",
    nameZh: "圣约翰大教堂与哥伦比亚大学洛氏图书馆",
    addr: "1047 Amsterdam Avenue & 535 West 116th Street",
    heightM: 53.0,
    year: 1892,
    style: 12,
    floors: 3,
    district: "Morningside Heights · Uptown (晨边高地 · 哥伦比亚大学)",
    lat: 40.80376,
    lon: -73.96165,
    rad: 95,
  },
];

// Fallback presets for signature viewpoints if not already emitted by manifest.json
const REQUIRED_NEW_PRESETS = [
  {
    id: "times_square",
    matchTokens: ["times", "时代广场"],
    nameZh: "时代广场",
    nameEn: "Times Square",
    lat: 40.75622,
    lon: -73.98656,
    lookAtElev: 58,
    camOffset: [165, 138, -235],
  },
  {
    id: "grand_central",
    matchTokens: ["grand central", "中央车站", "大中央"],
    nameZh: "中央车站",
    nameEn: "Grand Central Terminal",
    lat: 40.75273,
    lon: -73.97722,
    lookAtElev: 38,
    camOffset: [-135, 125, 255],
  },
  {
    id: "rockefeller",
    matchTokens: ["rockefeller", "30 rock", "洛克菲勒"],
    nameZh: "洛克菲勒 30 号",
    nameEn: "30 Rockefeller Plaza",
    lat: 40.75915,
    lon: -73.97967,
    lookAtElev: 118,
    camOffset: [295, 225, 275],
  },
  {
    id: "billionaires_row",
    matchTokens: ["billionaire", "central park tower", "steinway", "中央公园塔", "亿万富豪"],
    nameZh: "亿万富豪大道",
    nameEn: "Billionaires' Row (57th St)",
    lat: 40.7658,
    lon: -73.9795,
    lookAtElev: 220,
    camOffset: [-340, 290, -520],
  },
  {
    id: "hudson_yards_30",
    matchTokens: ["hudson", "edge", "哈德逊"],
    nameZh: "哈德逊广场 · Edge",
    nameEn: "30 Hudson Yards & The Edge",
    lat: 40.75395,
    lon: -74.00056,
    lookAtElev: 195,
    camOffset: [-420, 230, 340],
  },
  {
    id: "wash_sq_arch",
    matchTokens: ["washington", "华盛顿广场"],
    nameZh: "华盛顿广场拱门",
    nameEn: "Washington Square Arch",
    lat: 40.73124,
    lon: -73.99710,
    lookAtElev: 14,
    camOffset: [-48, 32, 92],
  },
  {
    id: "met_museum",
    matchTokens: ["metropolitan", "met museum", "大都会"],
    nameZh: "大都会博物馆",
    nameEn: "Metropolitan Museum of Art",
    lat: 40.77949,
    lon: -73.96355,
    lookAtElev: 22,
    camOffset: [215, 118, 125],
  },
  {
    id: "wall_street_nyse",
    matchTokens: ["nyse", "stock exchange", "40 wall", "华尔街", "纽交所"],
    nameZh: "华尔街 · 纽交所",
    nameEn: "Wall Street & NYSE",
    lat: 40.70695,
    lon: -74.01065,
    lookAtElev: 65,
    camOffset: [165, 145, 225],
  },
];

async function loadOptionalBinaryGeometry(url, options = null) {
  try {
    const geo = await loadBinaryGeometry(url, null, options);
    if (!geo || !geo.getAttribute("position") || geo.getAttribute("position").count === 0) {
      return null;
    }
    return geo;
  } catch (err) {
    console.warn(`Optional binary layer skipped (${url}):`, err.message);
    return null;
  }
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
const nextFrameFast = () =>
  Promise.race([nextFrame(), new Promise((r) => setTimeout(r, 40))]);
const yieldQuiet = () => new Promise((r) => setTimeout(r, 16)).then(nextFrameFast);
const yieldBreath = (ms = 120) => new Promise((r) => setTimeout(r, ms));

/**
 * Fast 50m-cell 2D spatial index over surface-level traffic_graph.json edges
 * (skipping elevated3D edges where Array.isArray(e[8])) for zero-allocation O(1)
 * roadbed (+0.28m) vs raised sidewalk (+0.44m) classification during Driving Mode.
 */
function buildSurfaceRoadAsphaltIndex(rawGraph) {
  const CELL = 50.0;
  const INV = 1.0 / CELL;
  const grid = new Map();
  const rawSegs = [];

  if (rawGraph && Array.isArray(rawGraph.edges)) {
    for (let i = 0; i < rawGraph.edges.length; i++) {
      const e = rawGraph.edges[i];
      if (!Array.isArray(e) || e.length < 6) continue;
      if (Array.isArray(e[8])) continue; // Elevated 3D deck handled by elevatedHighways
      const halfW = Math.max(3.0, Math.min(18.0, Number(e[2]) || 6.0));
      const pts = e[5];
      if (!Array.isArray(pts) || pts.length < 4) continue;
      const asphaltHalfW = halfW * 0.885;
      const apronHalfW = halfW * 1.12;
      const nPts = Math.floor(pts.length / 2);
      for (let s = 0; s < nPts - 1; s++) {
        const ax = Number(pts[s * 2]);
        const az = Number(pts[s * 2 + 1]);
        const bx = Number(pts[(s + 1) * 2]);
        const bz = Number(pts[(s + 1) * 2 + 1]);
        const dx = bx - ax;
        const dz = bz - az;
        const l2 = dx * dx + dz * dz;
        if (!Number.isFinite(l2) || l2 < 0.25) continue;
        const id = rawSegs.length / 7;
        rawSegs.push(ax, az, bx, bz, l2, asphaltHalfW, apronHalfW);
        const pad = apronHalfW + 1.0;
        const gx0 = Math.floor((Math.min(ax, bx) - pad) * INV);
        const gx1 = Math.floor((Math.max(ax, bx) + pad) * INV);
        const gz0 = Math.floor((Math.min(az, bz) - pad) * INV);
        const gz1 = Math.floor((Math.max(az, bz) + pad) * INV);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const k = (gx + 32768) * 65536 + (gz + 32768);
            let arr = grid.get(k);
            if (!arr) {
              arr = [];
              grid.set(k, arr);
            }
            arr.push(id);
          }
        }
      }
    }
  }

  const segData = new Float32Array(rawSegs);
  const hasSegs = segData.length > 0;

  return function isOnSurfaceRoadAsphalt(x, z) {
    if (!hasSegs) return true;
    const gx = Math.floor(x * INV);
    const gz = Math.floor(z * INV);
    const list = grid.get((gx + 32768) * 65536 + (gz + 32768));
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      const o = list[i] * 7;
      const ax = segData[o];
      const az = segData[o + 1];
      const bx = segData[o + 2];
      const bz = segData[o + 3];
      const l2 = segData[o + 4];
      const abx = bx - ax;
      const abz = bz - az;
      const rawT = ((x - ax) * abx + (z - az) * abz) / l2;
      const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
      const qx = ax + abx * t;
      const qz = az + abz * t;
      const dx = x - qx;
      const dz = z - qz;
      const lim = rawT <= 0.08 || rawT >= 0.92 ? segData[o + 6] : segData[o + 5];
      if (dx * dx + dz * dz <= lim * lim) return true;
    }
    return false;
  };
}

/**
 * Lightweight zero-GC Manhattan neighborhood reverse-lookup for aerial/street roaming
 * so `minimalChrome` Arrival Cards & `gtaRadar` footer stay live even outside Driving Mode.
 */
function lookupRoamNeighborhood(x, z) {
  if (z > 4950) return x < -3200 ? "New York Harbor" : "Battery Park · Harbor";
  if (z > 3500) {
    if (x < -3100) return "Jersey City Waterfront";
    if (x > 200) return "DUMBO · Brooklyn";
    return x < -1450 ? "Financial District" : "Civic Center · Seaport";
  }
  if (z > 2250) {
    if (x < -2700) return "Hudson River";
    if (x > 1350) return "Williamsburg · East River";
    return x < -1250 ? "Tribeca" : x < -250 ? "SoHo · Chinatown" : "Lower East Side";
  }
  if (z > 1050) {
    if (x < -1950) return "Hudson River Park";
    if (x < -650) return "Greenwich Village";
    return x < 420 ? "NoHo · Union Square" : "East Village";
  }
  if (z > -200) {
    if (x < -1850) return "Chelsea Piers";
    if (x < -650) return "Chelsea";
    return x < 420 ? "Flatiron · Midtown South" : "Gramercy · Murray Hill";
  }
  if (z > -1650) {
    if (x < -1850) return "Hudson River";
    if (x < -950) return "Hudson Yards";
    if (x < -200) return "Times Square · Midtown West";
    if (x < 1250) return "Midtown Manhattan";
    return x < 2450 ? "Midtown East · Turtle Bay" : "Long Island City";
  }
  if (z > -5400) {
    if (x < -220) return "Upper West Side";
    if (x < 1550) return "Central Park";
    return "Upper East Side";
  }
  if (z > -8200) return x < 1850 ? "Morningside Heights" : "Harlem";
  return "Washington Heights · Inwood";
}

// Iconic 16:45 Golden-Afternoon Diagonal Southwest Vista framing:
// One WTC + Financial District + Brooklyn Bridge + DUMBO/Williamsburg/LIC Queens
// + Hudson/East Rivers + Empire State + Hudson Yards + Midtown + NJ Waterfront!
const OPENING_CAM_POS = [-3550, 520, 6450];
const OPENING_CAM_TARGET = [-1350, 150, 2450];

async function initApp() {
  window.__NYC_APP_STARTED__ = true;
  const bootT0 = performance.now();
  const bootMetrics = {
    firstFrameMs: 0,
    coreReadyMs: 0,
    fullStreamMs: 0,
    baseLayersMs: 0,
    radarBakeMs: 0,
    destructIdxMs: 0,
    psoWarmupMs: 0,
  };
  let rafId = 0;
  let isTabHidden = Boolean(typeof document !== "undefined" && document.hidden);
  // Default true so transient document.hasFocus()===false during load never locks the game to eco FPS.
  let isWindowFocused = true;
  let blurEcoTimer = 0;
  let bgPausedCount = 0;
  let animateFnRef = null;

  function freezeStaticMesh(mesh) {
    if (!mesh) return;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
  }

  function freezeStaticGroup(grp) {
    if (!grp) return;
    grp.updateMatrixWorld(true);
    grp.traverse((obj) => {
      if (obj.isMesh) {
        obj.matrixAutoUpdate = false;
        obj.updateMatrix();
      }
    });
  }

  const canvas = document.getElementById("city-canvas");
  const hudRoot = document.getElementById("hud-root") || document.body;
  const loadOverlay = document.getElementById("loading-overlay");
  const loadStatus = document.getElementById("loading-status");
  const loadBar = document.getElementById("loading-bar");
  const loadPct = document.getElementById("loading-pct");
  const streamingPill = document.getElementById("streaming-pill");
  const streamingPillText = document.getElementById("streaming-pill-text");

  function setProgress(pct, msg) {
    if (loadBar) loadBar.style.width = `${Math.min(100, Math.round(pct))}%`;
    if (loadPct) loadPct.textContent = `${Math.min(100, Math.round(pct))}%`;
    if (msg && loadStatus) loadStatus.textContent = msg;
  }

  setProgress(3, "正在初始化 WebGL2 AgX 电影级光影渲染引擎...");

  // ---------- 1. Hardware Early-Z / Hi-Z Three.js WebGL2 Renderer & AgX Scene ----------
  // logarithmicDepthBuffer: false unlocks 100% NVIDIA Hardware Early-Z / Hi-Z (-8 to -12 ms on street/driving!)
  // paired with altitude-adaptive dynamic camera.near/far for razor-sharp 24-bit depth at all altitudes!
  let currentQuality = "high";
  let currentMaxDpr = computeOptimalMaxDpr(
    window.innerWidth,
    window.innerHeight,
    window.devicePixelRatio,
    currentQuality
  );

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    logarithmicDepthBuffer: false,
    powerPreference: "high-performance",
  });
  // Detect integrated GPU (e.g., Windows Optimus Intel Iris Xe / software rasterizers) so we can keep
  // full-color AgX tone mapping locked at 60 FPS without 13-pass RGBA16F post-process bandwidth stalls.
  const _glCtx = renderer.getContext();
  const _dbgInfoExt = _glCtx && _glCtx.getExtension ? _glCtx.getExtension("WEBGL_debug_renderer_info") : null;
  const gpuRendererStr = _glCtx
    ? String(_dbgInfoExt ? _glCtx.getParameter(_dbgInfoExt.UNMASKED_RENDERER_WEBGL) : _glCtx.getParameter(_glCtx.RENDERER))
    : "";
  const isIntegratedGpu = /Intel\(R\).*(Iris|UHD|HD Graphics)|Intel.*Graphics|SwiftShader|llvmpipe|Microsoft Basic/i.test(
    gpuRendererStr
  );
  function clampGroupTextureAnisotropy(rootGroup, maxAniso) {
    if (!rootGroup) return;
    const cap = Math.max(1, Math.min(16, Math.round(maxAniso)));
    const texKeys = ["map", "normalMap", "bumpMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"];
    const clampMat = (m) => {
      if (!m) return;
      for (let k = 0; k < texKeys.length; k++) {
        const tex = m[texKeys[k]];
        if (tex && typeof tex.anisotropy === "number" && tex.anisotropy > cap) {
          tex.anisotropy = cap;
          tex.needsUpdate = true;
        }
      }
    };
    rootGroup.traverse((obj) => {
      if (!obj || !obj.material) return;
      if (Array.isArray(obj.material)) {
        for (let i = 0; i < obj.material.length; i++) clampMat(obj.material[i]);
      } else {
        clampMat(obj.material);
      }
    });
  }
  // Unlock ANGLE/D3D11 multi-threaded KHR_parallel_shader_compile across all CPU cores!
  // Three.js default `checkShaderErrors = true` forces synchronous gl.getProgramInfoLog() serialization (+15..25s boot stall).
  renderer.debug.checkShaderErrors =
    typeof window !== "undefined" &&
    typeof window.location !== "undefined" &&
    window.location.search.includes("debugShaders=1");
  renderer.setPixelRatio(currentMaxDpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = isIntegratedGpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.85, 42000);
  camera.position.set(OPENING_CAM_POS[0], OPENING_CAM_POS[1], OPENING_CAM_POS[2]);

  const sky = createSkySystem(scene, renderer, { shadowRes: isIntegratedGpu ? 1024 : 2048 });
  const cloudSystem = createCloudSystem(scene);
  let postProcess;
  try {
    postProcess = createPostProcessPipeline(renderer, scene, camera, {
      initialQuality: currentQuality,
      startFastCrisp: isIntegratedGpu && currentQuality === "high",
    });
    if (typeof postProcess.setQuality === "function") {
      postProcess.setQuality(currentQuality);
    }
    if (isIntegratedGpu && currentQuality === "high" && typeof postProcess.setAutoFastCrisp === "function") {
      postProcess.setAutoFastCrisp(true);
    }
  } catch (ppErr) {
    console.warn("Post-processing fallback to direct render:", ppErr);
    postProcess = {
      render: () => {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      },
      resize: () => {},
      setSize: () => {},
      setQuality: () => {},
      getQuality: () => "perf",
      getMetrics: () => ({
        quality: "perf",
        dpr: renderer.getPixelRatio(),
        cssWidth: window.innerWidth,
        cssHeight: window.innerHeight,
        fullWidth: Math.floor(window.innerWidth * renderer.getPixelRatio()),
        fullHeight: Math.floor(window.innerHeight * renderer.getPixelRatio()),
        ssaoHalfRes: false,
        ssaoWidth: 0,
        ssaoHeight: 0,
      }),
    };
  }

  const framePacer = createFramePacer({
    syncMode: "lock60",
    targetFps: 60,
    locked: true,
    adaptiveScale: true,
    scaleSteps: isIntegratedGpu ? [1.0, 0.90, 0.82, 0.75] : [1.0, 0.94, 0.88, 0.85],
    scaleDownHoldMs: isIntegratedGpu ? 450 : 450,
    scaleCooldownMs: isIntegratedGpu ? 1000 : 1500,
  });
  framePacer.applyScaleToRenderer(
    renderer,
    postProcess,
    window.innerWidth,
    window.innerHeight,
    currentMaxDpr,
    currentQuality
  );

  const cityRoot = new THREE.Group();
  cityRoot.name = "Manhattan_1to1_Root";
  scene.add(cityRoot);

  // ---------- 2. Parallel Fetch: Manifest + 1:1 Terrain Elevation Grid + Code-Split Core Modules ----------
  setProgress(10, "正在读取 1:1 曼哈顿城市元数据与实测高程场...");
  const [
    manifest,
    terrain,
    { createCityBuildingMaterial, createDestructibleBuildingMaterial, createTacticalBuildingMaterial },
    { setArchitecturalTextureMaxAnisotropy },
    { createRoadMaterial, createRoadMarkingsMaterial, updateStreetHeadlights },
    { createSidewalkMaterial },
    { createParkGroundMaterial, createPlazaMaterial, createMedianMaterial },
    { createNYCWaterMaterial },
    { createMinimalChrome },
    { buildHeroLandmarks },
    { ALL_DISTRICT_BUILDERS },
    { buildManhattanBridges },
    { buildElevatedHighways },
    { createTunnelsAndPortals },
    { buildPedestrians },
    { buildOuterBoroughs },
    { createWorldPhysics },
    { createBuildingDestructionSystem },
    { createRoadCraterSystem },
    { createCrisisSectorsSystem },
    { createCityWarSim },
    { createTacticalUnitsSystem },
    { createZombieHordeSystem },
    { createTacticalHud },
    { createFogOfWarSystem },
    { createL4DInfectedPool },
    { createSubwayDungeon },
    { createAirdropSystem, AIRDROP_COSTS },
    { createPlayerVehicle },
    { createPlayerCharacter },
    { createGtaWeapons },
    { createGtaGameplay },
    { createDrivingAudio },
    { createGtaRadar },
    { createDrivingHud },
    { createGtaSmartphone },
    { createGtaHud },
    { createRadialWheel },
    { createWorldMapModal },
    { createStudioDrawer, STUDIO_WEATHER_HINTS, STUDIO_QUALITY_HINTS },
  ] = await Promise.all([
    fetch("/data/manifest.json").then((r) => r.json()),
    loadTerrainGrid("/data/terrain.bin"),
    import("./shaders/buildingMaterial.js"),
    import("./shaders/architecturalDetailTextures.js"),
    import("./shaders/roadMaterial.js"),
    import("./shaders/sidewalkMaterial.js"),
    import("./shaders/parkGroundMaterial.js"),
    import("./shaders/waterMaterial.js"),
    import("./ui/minimalChrome.js"),
    import("./landmarks/heroLandmarks.js"),
    import("./landmarks/districts/index.js"),
    import("./landmarks/bridges.js"),
    import("./world/elevatedHighways.js"),
    import("./world/tunnelsAndPortals.js"),
    import("./world/pedestrians.js"),
    import("./world/outerBoroughs.js"),
    import("./world/worldPhysics.js"),
    import("./world/buildingDestruction.js"),
    import("./world/roadCraters.js"),
    import("./world/crisisSectors.js"),
    import("./world/cityWarSim.js"),
    import("./world/tacticalUnits.js"),
    import("./world/zombieHorde.js"),
    import("./ui/tacticalHud.js"),
    import("./world/fogOfWarSystem.js"),
    import("./world/l4dInfectedPool.js"),
    import("./world/subwayDungeon.js"),
    import("./world/airdropSystem.js"),
    import("./world/playerVehicle.js"),
    import("./world/playerCharacter.js"),
    import("./world/gtaWeapons.js"),
    import("./world/gtaGameplay.js"),
    import("./world/drivingAudio.js"),
    import("./ui/gtaRadar.js"),
    import("./ui/drivingHud.js"),
    import("./ui/gtaSmartphone.js"),
    import("./ui/gtaHud.js"),
    import("./ui/radialWheel.js"),
    import("./ui/worldMapModal.js"),
    import("./ui/studioDrawer.js"),
  ]);

  let liveRooftopPropCount = manifest.stats.rooftopPropCount || 0;
  let liveStreetPropCount = manifest.stats.streetPropCount || 0;
  let livePedCount = 0;
  let lastCityStatsText = "";
  let studioDrawer = null;

  function updateCityStatsLine(pedCount = livePedCount) {
    livePedCount = pedCount;
    const statsExtra = liveRooftopPropCount + liveStreetPropCount;
    if (statsExtra > 0 && livePedCount > 0) {
      lastCityStatsText = `${manifest.stats.buildings.toLocaleString()} 建筑 · ${manifest.stats.streets.toLocaleString()} 街道 · ${statsExtra.toLocaleString()} 精模 · ${livePedCount.toLocaleString()} 行人 · 1m=1u`;
    } else if (livePedCount > 0) {
      lastCityStatsText = `${manifest.stats.buildings.toLocaleString()} 建筑 · ${manifest.stats.streets.toLocaleString()} 街道 · ${livePedCount.toLocaleString()} 行人 · 1m=1u`;
    } else if (statsExtra > 0) {
      lastCityStatsText = `${manifest.stats.buildings.toLocaleString()} 建筑 · ${manifest.stats.streets.toLocaleString()} 街道 · ${statsExtra.toLocaleString()} 精模 · 1m=1u`;
    } else {
      lastCityStatsText = `${manifest.stats.buildings.toLocaleString()} 建筑 · ${manifest.stats.upgraded3DParts.toLocaleString()} 栋3D摩天楼 · ${manifest.stats.streets.toLocaleString()} 街道 · 1m=1u`;
    }
    if (studioDrawer) studioDrawer.setCityStats(lastCityStatsText);
  }
  updateCityStatsLine(0);

  const camCtrl = createCameraController(camera, renderer.domElement, terrain.sample);

  // ---------- 3. Stage-1 Progressive Core Boot (Midtown + FiDi + CPS + Outer Boroughs + 48k Physics!) ----------
  setProgress(20, "正在并行加载曼哈顿核心街区、实景道路、外围城区与 89 座地标...");

  // Partition chunks into distance-prioritized "core" (boot immediately) vs "outer" (stream silently)
  const allChunks = manifest.chunks || [];
  const totalChunks = allChunks.length;
  function chunkMidtownDistSq(ch) {
    if (Array.isArray(ch.bbox) && ch.bbox.length >= 6) {
      const cx = 0.5 * (ch.bbox[0] + ch.bbox[3]);
      const cz = 0.5 * (ch.bbox[2] + ch.bbox[5]);
      const dx = cx;
      const dz = cz + 400; // Midtown Manhattan focus
      return dx * dx + dz * dz;
    }
    return Math.abs((ch.id || 0) - totalChunks * 0.45) * 1e6;
  }

  const hasPriorityTag = allChunks.some((c) => c.priority === "core" || c.priority === "outer");
  const sortedAllChunks = [...allChunks].sort((a, b) => chunkMidtownDistSq(a) - chunkMidtownDistSq(b));
  const bootCoreLimit = isIntegratedGpu ? 6 : 8;
  const coreChunks = sortedAllChunks.slice(0, Math.min(bootCoreLimit, sortedAllChunks.length));
  const outerChunks = sortedAllChunks.slice(Math.min(bootCoreLimit, sortedAllChunks.length));
  const loadedChunkMap = new Map();
  const inFlightChunkLoads = new Set();
  const MAX_RESIDENT_CHUNKS = isIntegratedGpu ? 10 : 14;
  const CHUNK_LOAD_RADIUS = 1650;
  const CHUNK_CPU_KEEP_RADIUS = 650;
  const CHUNK_CPU_RELEASE_RADIUS = 750;
  const CHUNK_EVICT_RADIUS = 2200;
  let lastChunkStreamCheck = -10;
  let legacyHydrated = false;
  let legacyHydratingPromise = null;
  let buildingChunkSyncDirty = false;
  void hasPriorityTag;

  setArchitecturalTextureMaxAnisotropy(isIntegratedGpu ? 4 : 16);
  const buildingMat = createCityBuildingMaterial({ enableDestruction: false });
  let damagedBuildingMat = null;
  const damagedChunkIdSet = new Set();
  function getDestructibleBuildingMaterial() {
    if (!damagedBuildingMat) {
      damagedBuildingMat = createDestructibleBuildingMaterial(buildingMat);
    }
    return damagedBuildingMat;
  }
  function upgradeBuildingChunkToDestructible(chunkId) {
    if (!Number.isFinite(chunkId)) return;
    damagedChunkIdSet.add(chunkId);
    const targetName = `Manhattan_Buildings_Chunk_${chunkId}`;
    for (let i = 0; i < buildingChunkMeshes.length; i++) {
      const m = buildingChunkMeshes[i];
      if (m && m.name === targetName && m.material !== damagedBuildingMat) {
        m.material = getDestructibleBuildingMaterial();
      }
    }
  }
  const buildingChunkMeshes = [];
  let loadedChunks = 0;

  function extractBboxXZ(ch, geo) {
    if (Array.isArray(ch.bbox) && ch.bbox.length >= 6) {
      return [ch.bbox[0], ch.bbox[3], ch.bbox[2], ch.bbox[5]];
    }
    const bb = geo.boundingBox;
    if (bb) return [bb.min.x, bb.max.x, bb.min.z, bb.max.z];
    return [-5000, 7000, -16000, 7000];
  }

  // Kick off all essential core network fetches FIRST so network I/O overlaps 100% with CPU landmark building!
  // Static non-destructible layers release CPU typed arrays immediately after WebGL2 buffer upload (0% heap waste!).
  const STATIC_RELEASE_OPTS = { releaseCpuAfterUpload: true };
  const baseLayersPromise = Promise.all([
    loadBinaryGeometry("/data/land.bin", null, STATIC_RELEASE_OPTS),
    loadBinaryGeometry("/data/parks.bin", null, STATIC_RELEASE_OPTS),
    loadBinaryGeometry("/data/lakes.bin", null, STATIC_RELEASE_OPTS),
    loadBinaryGeometry("/data/piers.bin", null, STATIC_RELEASE_OPTS),
    loadBinaryGeometry("/data/roads.bin", null, STATIC_RELEASE_OPTS),
    loadOptionalBinaryGeometry("/data/harbor_water.bin", STATIC_RELEASE_OPTS),
    loadOptionalBinaryGeometry("/data/road_markings.bin", STATIC_RELEASE_OPTS),
    loadOptionalBinaryGeometry("/data/medians.bin", STATIC_RELEASE_OPTS),
    loadOptionalBinaryGeometry("/data/plazas.bin", STATIC_RELEASE_OPTS),
    loadOptionalBinaryGeometry("/data/sidewalks.bin", STATIC_RELEASE_OPTS),
    fetch("/data/buildings_index.bin").then((r) => r.arrayBuffer()),
    fetch("/data/buildings_bins.bin").then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null),
    fetch("/data/traffic_graph.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  const elevatedHighwaysPromise = buildElevatedHighways("/data/elevated_roads.json", {
    sampleTerrain: terrain.sample,
  }).catch((err) => {
    console.warn("Elevated highways skipped:", err);
    return null;
  });

  const tunnelsSystem = createTunnelsAndPortals(terrain.sample);
  const tunnelsReadyPromise = tunnelsSystem.readyPromise.catch((err) => {
    console.warn("Tunnels & portals skipped:", err);
    return false;
  });

  const pedSystemPromise = Promise.resolve(null);

  let coreChunksLoaded = 0;
  const coreGeosPromise = Promise.all(
    coreChunks.map(async (ch) => {
      const geo = await loadBinaryGeometry(`/${ch.file}`, ch.bbox);
      coreChunksLoaded++;
      const pct = 32 + (coreChunksLoaded / Math.max(1, coreChunks.length)) * 58;
      setProgress(pct, `正在加载核心街区分块 ${coreChunksLoaded}/${coreChunks.length} (下城 · 中城 · 中央公园南)...`);
      return { ch, geo };
    })
  );

  // Build Pure-Code Water materials, 89 Hero Landmarks, 5 Iconic Bridges, Manhattan Waterfront Piers & 5-DC GTA World Physics on CPU while core binaries download!
  const riverWaterMat = createNYCWaterMaterial(false);
  const lakeWaterMat = createNYCWaterMaterial(true);

  const heroSystem = buildHeroLandmarks(terrain.sample, ALL_DISTRICT_BUILDERS, {
    maxAnisotropy: isIntegratedGpu ? 4 : 8,
  });
  const bridgeSystem = buildManhattanBridges();
  const outerBoroughs = buildOuterBoroughs(terrain.sample);
  const worldPhysics = createWorldPhysics({ sampleTerrain: terrain.sample });
  if (isIntegratedGpu) {
    clampGroupTextureAnisotropy(heroSystem.group, 4);
    clampGroupTextureAnisotropy(bridgeSystem.group, 4);
  }

  cityRoot.add(heroSystem.group);
  cityRoot.add(bridgeSystem.group);
  scene.add(outerBoroughs.group);
  scene.add(worldPhysics.group);

  // Free ~140-180 MB of live JS Heap from static non-raycasted HeroZone_* Mega-Batch meshes after GPU upload!
  heroSystem.group.traverse((obj) => {
    if (obj && obj.isMesh && obj.geometry && typeof obj.name === "string" && obj.name.includes("_Mega")) {
      attachPerAttributeCpuRelease(obj.geometry);
    }
  });

  // Register bridge tower/anchorage solid pier colliders (80 piers, 100% open vehicular portals!)
  if (typeof bridgeSystem.getBridgePierColliders === "function") {
    worldPhysics.registerSolidPiers(bridgeSystem.getBridgePierColliders());
  }

  // Pre-compute zero-allocation shadow-culling descriptor list for all 89 Hero Landmarks (~105 groups) & 5 Bridges,
  // enforce frustumCulled=true on every hero mesh, and register tiny low-rise plazas/sculptures for 1,600m far-distance culling
  // while keeping every skyline skyscraper 100% visible at ALL distances!
  const shadowCullGroups = [];
  const tinyHeroCullGroups = [];
  const tmpBox3 = new THREE.Box3();
  let heroMeshCount = 0;

  function registerShadowCullParent(parentGroup, isHeroRoot = false) {
    for (let i = 0; i < parentGroup.children.length; i++) {
      const child = parentGroup.children[i];
      const shadowMeshes = [];
      child.traverse((obj) => {
        if (obj.isMesh) {
          obj.frustumCulled = true;
          if (isHeroRoot) heroMeshCount++;
          if (obj.castShadow) shadowMeshes.push(obj);
        }
      });

      let cx = 0;
      let cz = 0;
      let radius = 80;
      let rawRadius = 80;
      let computedBox = false;
      if (child.userData?.boundsCenter && typeof child.userData.boundsRadius === "number") {
        cx = child.userData.boundsCenter.x;
        cz = child.userData.boundsCenter.z;
        rawRadius = child.userData.boundsRadius;
        radius = Math.max(15, rawRadius);
      } else {
        child.updateMatrixWorld(true);
        tmpBox3.setFromObject(child);
        computedBox = true;
        if (!tmpBox3.isEmpty()) {
          cx = 0.5 * (tmpBox3.min.x + tmpBox3.max.x);
          cz = 0.5 * (tmpBox3.min.z + tmpBox3.max.z);
          rawRadius = 0.5 * Math.hypot(tmpBox3.max.x - tmpBox3.min.x, tmpBox3.max.z - tmpBox3.min.z);
          radius = Math.max(15, rawRadius);
        } else {
          cx = child.position.x;
          cz = child.position.z;
        }
      }

      if (shadowMeshes.length > 0) {
        shadowCullGroups.push({
          x: cx,
          z: cz,
          r: radius,
          meshes: shadowMeshes,
          prevCast: true,
        });
      }

      // Fast horizontal far-distance cull (> 1,600m) ONLY for tiny low-rise plazas/sculptures/skybridges
      // (boundsRadius < 24 && height < 15); all skyline skyscrapers stay 100% visible at ALL distances!
      if (isHeroRoot && rawRadius > 0 && rawRadius < 24) {
        if (!computedBox) {
          child.updateMatrixWorld(true);
          tmpBox3.setFromObject(child);
        }
        const heightM = tmpBox3.isEmpty() ? 0 : tmpBox3.max.y - tmpBox3.min.y;
        if (heightM > 0 && heightM < 15) {
          tinyHeroCullGroups.push({
            obj: child,
            x: cx,
            z: cz,
            maxDistSq: 1600 * 1600,
            prevVis: true,
          });
        }
      }
    }
  }
  registerShadowCullParent(heroSystem.group, true);
  registerShadowCullParent(bridgeSystem.group, false);
  freezeStaticGroup(heroSystem.group);
  freezeStaticGroup(bridgeSystem.group);
  freezeStaticGroup(outerBoroughs.group);

  // Await Stage-1 Core Layers + Core Building Chunks + 3D Elevated Highways ONLY!
  // Tunnels, Tripo Pedestrians & building destruction data hydrate asynchronously without blocking boot overlay dismissal.
  const [
    [landGeo, parksGeo, lakesGeo, piersGeo, roadsGeo, harborWaterGeo, roadMarkingsGeo, mediansGeo, plazasGeo, sidewalksGeo, idxBuf, bldgBinsBuf, trafficGraphRaw],
    coreGeoResults,
    elevatedHighways,
  ] = await Promise.all([
    baseLayersPromise,
    coreGeosPromise,
    elevatedHighwaysPromise,
  ]);
  bootMetrics.baseLayersMs = Math.round(performance.now() - bootT0);

  // Mount Physically Dry Cropped harbor_water.bin (0.0000 m² ocean under Manhattan, ZERO rotation, exact horizon bounds!)
  let oceanPlane;
  if (harborWaterGeo) {
    harborWaterGeo.computeBoundingBox();
    const bb = harborWaterGeo.boundingBox;
    if (bb && typeof riverWaterMat.setHarborBounds === "function") {
      const cx = 0.5 * (bb.min.x + bb.max.x);
      const cz = 0.5 * (bb.min.z + bb.max.z);
      const hx = 0.5 * (bb.max.x - bb.min.x);
      const hz = 0.5 * (bb.max.z - bb.min.z);
      let maxL1 = 0;
      const posAttr = harborWaterGeo.getAttribute("position");
      if (posAttr) {
        for (let i = 0; i < posAttr.count; i++) {
          const l1 = Math.abs(posAttr.getX(i) - cx) + Math.abs(posAttr.getZ(i) - cz);
          if (l1 > maxL1) maxL1 = l1;
        }
      }
      const detectedR =
        maxL1 > 0
          ? Math.max(0, Math.min(Math.min(hx, hz) * 0.48, ((hx + hz) - maxL1) / (2.0 - Math.SQRT2)))
          : 0;
      const wideHarbor = bb.min.x < -7000;
      const cornerR = Math.max(detectedR, wideHarbor ? 2600.0 : 550.0);
      const fadeWidth = wideHarbor ? 1800.0 : 950.0;
      riverWaterMat.setHarborBounds(bb.min.x, bb.max.x, bb.min.z, bb.max.z, fadeWidth, cornerR);
    }
    oceanPlane = new THREE.Mesh(harborWaterGeo, riverWaterMat);
    oceanPlane.name = "Manhattan_Harbor_Water";
    oceanPlane.position.set(0, 0, 0);
    oceanPlane.rotation.set(0, 0, 0);
  } else {
    if (typeof riverWaterMat.setHorizonFadeEnabled === "function") {
      riverWaterMat.setHorizonFadeEnabled(false);
    }
    oceanPlane = new THREE.Mesh(new THREE.PlaneGeometry(65000, 65000), riverWaterMat);
    oceanPlane.name = "Manhattan_Harbor_Water_Fallback";
    oceanPlane.rotation.x = -Math.PI * 0.5;
    oceanPlane.position.set(0, 0, -3500);
  }
  oceanPlane.renderOrder = -10;
  disableRaycastIfReleased(oceanPlane);
  freezeStaticMesh(oceanPlane);
  scene.add(oceanPlane);

  const landMat = createSidewalkMaterial();
  const landTiled = createTiledGroundLayer("Manhattan_Landmass", landGeo, landMat, {
    cellSize: 450,
    receiveShadow: true,
    castShadow: false,
    releaseIndexCpu: true,
  });
  const landMesh = landTiled.fullMesh;
  disableRaycastIfReleased(landMesh);
  cityRoot.add(landTiled.group);

  let sidewalksTiled = null;
  let sidewalksMesh = null;
  if (sidewalksGeo) {
    sidewalksTiled = createTiledGroundLayer("Manhattan_Sidewalks", sidewalksGeo, landMat, {
      cellSize: 450,
      receiveShadow: true,
      castShadow: false,
      releaseIndexCpu: true,
    });
    sidewalksMesh = sidewalksTiled.fullMesh;
    cityRoot.add(sidewalksTiled.group);
  }

  const parksMat = createParkGroundMaterial();
  const parksTiled = createTiledGroundLayer("Manhattan_Parks", parksGeo, parksMat, {
    cellSize: 450,
    receiveShadow: true,
    castShadow: false,
    releaseIndexCpu: true,
  });
  const parksMesh = parksTiled.fullMesh;
  disableRaycastIfReleased(parksMesh);
  cityRoot.add(parksTiled.group);

  const lakesMesh = new THREE.Mesh(lakesGeo, lakeWaterMat);
  lakesMesh.name = "CentralPark_Lakes";
  disableRaycastIfReleased(lakesMesh);
  freezeStaticMesh(lakesMesh);
  cityRoot.add(lakesMesh);

  const piersMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.06 });
  const piersMesh = new THREE.Mesh(piersGeo, piersMat);
  piersMesh.name = "Manhattan_Piers";
  piersMesh.receiveShadow = true;
  disableRaycastIfReleased(piersMesh);
  freezeStaticMesh(piersMesh);
  cityRoot.add(piersMesh);

  const roadMat = createRoadMaterial();
  const roadsTiled = createTiledGroundLayer("Manhattan_Streets", roadsGeo, roadMat, {
    cellSize: 450,
    receiveShadow: true,
    castShadow: false,
    releaseIndexCpu: true,
  });
  const roadsMesh = roadsTiled.fullMesh;
  disableRaycastIfReleased(roadsMesh);
  cityRoot.add(roadsTiled.group);

  const roadMarkingsMat = createRoadMarkingsMaterial();
  let roadMarkingsTiled = null;
  let roadMarkingsMesh = null;
  if (roadMarkingsGeo) {
    roadMarkingsTiled = createTiledGroundLayer("Manhattan_Road_Markings", roadMarkingsGeo, roadMarkingsMat, {
      cellSize: 450,
      receiveShadow: true,
      castShadow: false,
      renderOrder: 2,
      releaseIndexCpu: true,
    });
    roadMarkingsMesh = roadMarkingsTiled.fullMesh;
    disableRaycastIfReleased(roadMarkingsMesh);
    cityRoot.add(roadMarkingsTiled.group);
  }

  // Phase 19: True 3D Sunken Road Craters + 5 Curated Crisis Sectors + Tactical Forces
  const roadCraters = createRoadCraterSystem({
    sampleTerrain: terrain.sample,
    roadMat,
    roadMarkingsMat,
  });
  cityRoot.add(roadCraters.group);

  const crisisSectors = createCrisisSectorsSystem({
    sampleTerrain: terrain.sample,
    roadCraters,
  });
  cityRoot.add(crisisSectors.group);

  let tacticalBuildingMat = null;
  let tacticalMatReady = false;
  let tacticalUnits = null;
  let zombieHorde = null;
  let cityWarSim = null;
  let fogOfWar = null;
  let subwayDungeon = null;
  let l4dInfectedPool = null;
  let airdropSystem = null;
  let tacticalHud = null;
  let tacticalOrderMode = ""; // "" | "artillery" | "barricade" | "mine" | "clear" | "airdrop_*"
  let legacyGtaEnabled = false;
  let possessedMobileSquadIdx = -1;
  let flashlightOn = false;
  let crisisVehicleMode = false;
  let lastSubwayAmbushSeed = -1;
  let lastTankHeMs = 0;
  let lastTankCoaxMs = 0;
  let wasUndergroundSubway = false;
  let tacticalPaused = false;
  let boxSelectStart = null;
  let boxSelectDragging = false;
  let lastTrafficVisible = false;
  let lastPedsVisible = false;

  // Single permanent L4D tactical flashlight SpotLight (intensity-only toggle — NEVER toggle .visible!)
  const l4dFlashlight = new THREE.SpotLight(0xfff4d8, 0.0, 44.0, 0.48, 0.65, 1.4);
  l4dFlashlight.castShadow = false;
  l4dFlashlight.visible = true;
  const l4dFlashlightTarget = new THREE.Object3D();
  l4dFlashlight.target = l4dFlashlightTarget;
  scene.add(l4dFlashlight);
  scene.add(l4dFlashlightTarget);

  function syncCrisisWorldIsolation() {
    // Crisis FPS Mobile Squad possession & air-dropped tank stay strictly inside Crisis Mode (zero legacy GTA traffic/peds!)
    const isActionFree = (isDriving() && !crisisVehicleMode) || (isOnFoot() && possessedMobileSquadIdx < 0);
    const allowCivilianWorld = Boolean(legacyGtaEnabled || isActionFree);
    const showTraffic = Boolean(trafficOn && allowCivilianWorld);
    const showPeds = Boolean(trafficOn && allowCivilianWorld);
    lastTrafficVisible = showTraffic;
    lastPedsVisible = showPeds;
    if (natureSystem && typeof natureSystem.setTrafficVisible === "function") {
      natureSystem.setTrafficVisible(showTraffic);
    }
    if (pedSystem && typeof pedSystem.setVisible === "function") {
      pedSystem.setVisible(showPeds);
    }
  }

  function setTacticalPaused(next) {
    tacticalPaused = Boolean(next);
    if (tacticalHud && typeof tacticalHud.setPaused === "function") {
      tacticalHud.setPaused(tacticalPaused);
    }
    return tacticalPaused;
  }

  function resetCurrentCrisisSector() {
    roadCraters.restoreAll();
    ManhattanGameAPI.restoreAll();
    tacticalUnits.resetSquadHealth();
    setTacticalPaused(false);
    if (zombieHorde) zombieHorde.resetForSector(crisisSectors.getSector(crisisSectors.getActiveSectorId()));
    sky.invalidateShadows();
    forceShadowNow = true;
  }
  const swappedTacticalChunks = new Set();
  let lastRevealSwapFrame = -99;
  const _lastRevealFocus = new THREE.Vector2(1e9, 1e9);
  let _revealFrameCount = 0;

  const medianMat = createMedianMaterial();
  let mediansTiled = null;
  let mediansMesh = null;
  if (mediansGeo) {
    mediansTiled = createTiledGroundLayer("Manhattan_Medians", mediansGeo, medianMat, {
      cellSize: 450,
      receiveShadow: true,
      castShadow: false,
      releaseIndexCpu: true,
    });
    mediansMesh = mediansTiled.fullMesh;
    disableRaycastIfReleased(mediansMesh);
    cityRoot.add(mediansTiled.group);
  }

  const plazaMat = createPlazaMaterial();
  let plazasMesh = null;
  if (plazasGeo) {
    plazasMesh = new THREE.Mesh(plazasGeo, plazaMat);
    plazasMesh.name = "Manhattan_Pedestrian_Plazas";
    plazasMesh.receiveShadow = true;
    disableRaycastIfReleased(plazasMesh);
    freezeStaticMesh(plazasMesh);
    cityRoot.add(plazasMesh);
  }

  const surfaceMaterials = [roadMat, roadMarkingsMat, landMat, parksMat, plazaMat, medianMat];
  let elevGuardrailMesh = null;
  let elevGuardrailTiled = null;
  const elevShadowMeshes = [];
  const elevShadowTiled = [];
  const elevTiledLayers = [];
  const ELEV_TILE_TARGETS = new Set([
    "Elevated_Asphalt_Decks",
    "Elevated_Concrete_Structures_Barriers_Piers",
    "Elevated_Riveted_Steel_Girders_Bents_125Arches",
    "Elevated_Galvanized_Guardrails_Gantries_LampPoles",
  ]);
  if (elevatedHighways) {
    if (isIntegratedGpu) {
      clampGroupTextureAnisotropy(elevatedHighways.group, 4);
    }
    scene.add(elevatedHighways.group);
    const elevChildren = elevatedHighways.group.children.slice();
    for (let i = 0; i < elevChildren.length; i++) {
      const child = elevChildren[i];
      if (!child) continue;
      if (
        ELEV_TILE_TARGETS.has(child.name) &&
        child.isMesh &&
        child.geometry &&
        !child.geometry.index &&
        (child.geometry.getAttribute("position")?.count || 0) >= 3000
      ) {
        const tiled = createTiledGroundLayer(child.name, child.geometry, child.material, {
          cellSize: 550,
          castShadow: child.castShadow,
          receiveShadow: child.receiveShadow,
          allowRaycast: true,
        });
        elevatedHighways.group.remove(child);
        elevatedHighways.group.add(tiled.group);
        elevTiledLayers.push(tiled);
        if (child.name === "Elevated_Galvanized_Guardrails_Gantries_LampPoles") {
          elevGuardrailTiled = tiled;
        } else if (
          child.name === "Elevated_Concrete_Structures_Barriers_Piers" ||
          child.name === "Elevated_Riveted_Steel_Girders_Bents_125Arches"
        ) {
          elevShadowTiled.push(tiled);
        }
        continue;
      }
      if (child.name === "Elevated_Galvanized_Guardrails_Gantries_LampPoles") {
        elevGuardrailMesh = child;
      } else if (
        child.name === "Elevated_Concrete_Structures_Barriers_Piers" ||
        child.name === "Elevated_Riveted_Steel_Girders_Bents_125Arches"
      ) {
        elevShadowMeshes.push(child);
      }
    }
    const elevMats = elevatedHighways.getMaterials();
    for (let i = 0; i < elevMats.length; i++) {
      surfaceMaterials.push(elevMats[i]);
    }
    // Register 2,333 elevated viaduct/ramp/Rotunda pier colliders into World Physics!
    if (typeof elevatedHighways.getSupportPierColliders === "function") {
      worldPhysics.registerSolidPiers(elevatedHighways.getSupportPierColliders());
    }
  }
  let playerVehicle = null;
  let gtaWeapons = null;
  let gtaGameplay = null;
  let tunnelsPsoWarmFrames = 0;
  let pedPsoWarmFrames = 0;
  let tunnelsWarmDone = false;
  let pedWarmDone = false;
  let forceShadowNow = false;
  let simElapsed = 0;
  let tunnelsWired = false;
  function wireTunnelsMaterialsAndLinks() {
    if (!tunnelsSystem) return;
    if (typeof tunnelsSystem.getMaterials === "function") {
      const tunMats = tunnelsSystem.getMaterials();
      for (let i = 0; i < tunMats.length; i++) {
        if (!surfaceMaterials.includes(tunMats[i])) {
          surfaceMaterials.push(tunMats[i]);
        }
      }
    }
    if (
      typeof tunnelsSystem.getWaterCutoutBoxes === "function" &&
      riverWaterMat.userData &&
      typeof riverWaterMat.userData.setTrenchCutouts === "function"
    ) {
      riverWaterMat.userData.setTrenchCutouts(tunnelsSystem.getWaterCutoutBoxes());
    }
    if (elevatedHighways && typeof elevatedHighways.setTunnelSystem === "function") {
      elevatedHighways.setTunnelSystem(tunnelsSystem);
    }
    if (playerVehicle && typeof playerVehicle.setTunnelAndWaterfrontSystem === "function") {
      playerVehicle.setTunnelAndWaterfrontSystem(tunnelsSystem);
    }
    tunnelsWired = true;
  }
  if (tunnelsSystem) {
    scene.add(tunnelsSystem.group);
    wireTunnelsMaterialsAndLinks();
    tunnelsReadyPromise.then((ok) => {
      if (!ok || !tunnelsSystem) return;
      wireTunnelsMaterialsAndLinks();
      if (typeof tunnelsSystem.update === "function") {
        tunnelsSystem.update(sky.getNightFactor(), simElapsed);
      }
      if (window.__NYC_APP_BOOTED__ && !isTabHidden && !tunnelsWarmDone && typeof tunnelsSystem.setWarmup === "function") {
        tunnelsWarmDone = true;
        tunnelsSystem.setWarmup(true, camera);
        tunnelsPsoWarmFrames = 1;
      }
      sky.invalidateShadows();
      forceShadowNow = true;
    });
  }

  function distToChunkBboxXZ(ch, x, z) {
    if (!ch || !Array.isArray(ch.bbox) || ch.bbox.length < 6) return 0;
    const b = ch.bbox;
    const dx = Math.max(b[0] - x, 0, x - b[3]);
    const dz = Math.max(b[2] - z, 0, z - b[5]);
    return Math.hypot(dx, dz);
  }

  function attachBuildingChunk(ch, geo, cpuReleased = false) {
    let mesh = null;
    if (geo && geo.getAttribute("position") && geo.getAttribute("position").count > 0) {
      const mat = damagedChunkIdSet.has(ch.id) ? getDestructibleBuildingMaterial() : buildingMat;
      mesh = new THREE.Mesh(geo, mat);
      mesh.name = `Manhattan_Buildings_Chunk_${ch.id}`;
      mesh.userData.bboxXZ = extractBboxXZ(ch, geo);
      mesh.userData.chunkId = ch.id;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      freezeStaticMesh(mesh);
      cityRoot.add(mesh);
      buildingChunkMeshes.push(mesh);
      if (playerVehicle) playerVehicle.registerBuildingChunk(mesh);
    }
    if (ch && ch.id !== undefined) {
      loadedChunkMap.set(ch.id, {
        ch,
        mesh,
        lastUsedMs: performance.now(),
        cpuReleased: Boolean(cpuReleased),
      });
    }
    loadedChunks = loadedChunkMap.size;
    if (window.__NYC_STREAM_STATE__) window.__NYC_STREAM_STATE__.loadedChunks = loadedChunks;
    return mesh;
  }

  function evictBuildingChunk(chunkId) {
    const entry = loadedChunkMap.get(chunkId);
    if (!entry) return false;
    const m = entry.mesh;
    if (m) {
      if (swappedTacticalChunks.has(m)) swappedTacticalChunks.delete(m);
      cityRoot.remove(m);
      const idx = buildingChunkMeshes.indexOf(m);
      if (idx !== -1) buildingChunkMeshes.splice(idx, 1);
      if (playerVehicle && typeof playerVehicle.unregisterBuildingChunk === "function") {
        playerVehicle.unregisterBuildingChunk(m);
      }
      if (m.geometry) m.geometry.dispose();
    }
    loadedChunkMap.delete(chunkId);
    loadedChunks = loadedChunkMap.size;
    if (window.__NYC_STREAM_STATE__) window.__NYC_STREAM_STATE__.loadedChunks = loadedChunks;
    buildingChunkSyncDirty = true;
    return true;
  }

  function updateBuildingChunkStreaming(focusX, focusZ, camAGL = 120, elapsedSec = 0, force = false) {
    if (!Number.isFinite(focusX) || !Number.isFinite(focusZ)) return;
    if (!force && elapsedSec - lastChunkStreamCheck < 0.35) return;
    lastChunkStreamCheck = elapsedSec;

    const nowMs = performance.now();
    const effLoadRadius = legacyHydrated
      ? Math.max(CHUNK_LOAD_RADIUS, 2600)
      : camAGL > 900
        ? Math.max(CHUNK_LOAD_RADIUS, 2100)
        : CHUNK_LOAD_RADIUS;

    // 1. Touch nearby chunks & release CPU arrays on distant undamaged chunks (> 750m)
    const missing = [];
    for (let i = 0; i < sortedAllChunks.length; i++) {
      const ch = sortedAllChunks[i];
      const dist = distToChunkBboxXZ(ch, focusX, focusZ);
      const entry = loadedChunkMap.get(ch.id);
      if (entry) {
        if (dist <= effLoadRadius) entry.lastUsedMs = nowMs;
        if (
          entry.mesh &&
          !entry.cpuReleased &&
          !damagedChunkIdSet.has(ch.id) &&
          dist > CHUNK_CPU_RELEASE_RADIUS
        ) {
          releaseGeometryCpuArrays(entry.mesh.geometry);
          entry.cpuReleased = true;
        }
      } else if (dist <= effLoadRadius && !inFlightChunkLoads.has(ch.id)) {
        missing.push({ ch, dist });
      }
    }

    // 2. Evict oldest undamaged LRU chunk > 2,200m when exceeding resident cap (strictly unless legacy full roam)
    if (!legacyHydrated && loadedChunkMap.size > MAX_RESIDENT_CHUNKS) {
      const evictCandidates = [];
      for (const [id, entry] of loadedChunkMap.entries()) {
        if (damagedChunkIdSet.has(id)) continue;
        const dist = distToChunkBboxXZ(entry.ch, focusX, focusZ);
        if (dist > CHUNK_EVICT_RADIUS) {
          evictCandidates.push({ id, lastUsedMs: entry.lastUsedMs, dist });
        }
      }
      evictCandidates.sort((a, b) => a.lastUsedMs - b.lastUsedMs || b.dist - a.dist);
      for (let i = 0; i < evictCandidates.length && loadedChunkMap.size > MAX_RESIDENT_CHUNKS; i++) {
        evictBuildingChunk(evictCandidates[i].id);
      }
    }

    // 3. Stream up to 2 nearest missing chunks concurrently (keeping CPU arrays if <= 650m)
    if (missing.length > 0 && inFlightChunkLoads.size < 2) {
      missing.sort((a, b) => a.dist - b.dist);
      const slots = Math.min(2 - inFlightChunkLoads.size, missing.length);
      for (let i = 0; i < slots; i++) {
        const { ch, dist } = missing[i];
        const releaseCpu = dist > CHUNK_CPU_KEEP_RADIUS;
        inFlightChunkLoads.add(ch.id);
        loadBinaryGeometry(`/${ch.file}`, ch.bbox, releaseCpu ? STATIC_RELEASE_OPTS : null)
          .then((geo) => {
            inFlightChunkLoads.delete(ch.id);
            if (!loadedChunkMap.has(ch.id)) {
              attachBuildingChunk(ch, geo, releaseCpu);
              buildingChunkSyncDirty = true;
              updateShadowCulling();
              if (!legacyHydrated && loadedChunkMap.size > MAX_RESIDENT_CHUNKS) {
                const ev = [];
                for (const [id, entry] of loadedChunkMap.entries()) {
                  if (damagedChunkIdSet.has(id)) continue;
                  const d = distToChunkBboxXZ(entry.ch, focusX, focusZ);
                  if (d > CHUNK_EVICT_RADIUS) ev.push({ id, lastUsedMs: entry.lastUsedMs, d });
                }
                ev.sort((a, b) => a.lastUsedMs - b.lastUsedMs || b.d - a.d);
                for (let k = 0; k < ev.length && loadedChunkMap.size > MAX_RESIDENT_CHUNKS; k++) {
                  evictBuildingChunk(ev[k].id);
                }
              }
            } else if (geo) {
              geo.dispose();
            }
          })
          .catch((err) => {
            inFlightChunkLoads.delete(ch.id);
            console.warn(`LRU chunk ${ch.file} failed:`, err);
          });
      }
    }

    if (buildingChunkSyncDirty && buildingDestruction && typeof buildingDestruction.setBuildingChunkMeshes === "function") {
      buildingChunkSyncDirty = false;
      buildingDestruction.setBuildingChunkMeshes(buildingChunkMeshes);
      lastRevealSwapFrame = -99;
    }
  }

  for (const { ch, geo } of coreGeoResults) {
    attachBuildingChunk(ch, geo, false);
  }

  // ---------- 4. Dynamic Night Landmark Accent PointLights (zero perf hit, castShadow=false) ----------
  const nightAccentGroup = new THREE.Group();
  nightAccentGroup.name = "NYC_Night_Landmark_Accents";
  scene.add(nightAccentGroup);

  const tsPos = latLonToLocal(40.7570, -73.9860);
  const gcPos = latLonToLocal(40.7521, -73.9776);
  const esbPos = latLonToLocal(40.7484405, -73.9856644);
  const stpCenter = latLonToLocal(40.758503, -73.976130);
  const stpRoseX = stpCenter.x - Math.cos((28.9 * Math.PI) / 180) * 56.0;
  const stpRoseZ = stpCenter.z - Math.sin((28.9 * Math.PI) / 180) * 56.0;

  function makeAccentLight(hex, x, y, z, maxIntensity) {
    const light = new THREE.PointLight(hex, 0.0, 220, 1.6);
    light.castShadow = false;
    light.position.set(x, y, z);
    light.userData.maxIntensity = maxIntensity;
    nightAccentGroup.add(light);
    return light;
  }

  const tsAccentLight = makeAccentLight(0xff48c4, tsPos.x, terrain.sample(tsPos.x, tsPos.z) + 28, tsPos.z, 1150);
  const gcAccentLight = makeAccentLight(0xffbf6e, gcPos.x, terrain.sample(gcPos.x, gcPos.z) + 24, gcPos.z, 920);
  const esbAccentLight = makeAccentLight(0xffd27a, esbPos.x, terrain.sample(esbPos.x, esbPos.z) + 355, esbPos.z, 1050);
  const stpAccentLight = makeAccentLight(0xffa94d, stpRoseX, terrain.sample(stpRoseX, stpRoseZ) + 24, stpRoseZ, 850);
  const tsMagenta = new THREE.Color(0xff48c4);
  const tsCyan = new THREE.Color(0x32e0ff);

  function updateAccentLights(nightFactor, elapsed) {
    const nightGlow = THREE.MathUtils.smoothstep(nightFactor, 0.10, 0.85);
    if (nightGlow <= 0.001) {
      tsAccentLight.intensity = 0;
      gcAccentLight.intensity = 0;
      esbAccentLight.intensity = 0;
      stpAccentLight.intensity = 0;
      return;
    }
    const neonPulse = 0.5 + 0.5 * Math.sin(elapsed * 0.45);
    tsAccentLight.color.lerpColors(tsMagenta, tsCyan, neonPulse);
    tsAccentLight.intensity = tsAccentLight.userData.maxIntensity * nightGlow * (0.92 + 0.08 * Math.sin(elapsed * 1.9));
    gcAccentLight.intensity = gcAccentLight.userData.maxIntensity * nightGlow;
    esbAccentLight.intensity = esbAccentLight.userData.maxIntensity * nightGlow;
    stpAccentLight.intensity = stpAccentLight.userData.maxIntensity * nightGlow;
  }

  // Living-city systems (pedSystem, tunnels hydration & destructData mount asynchronously without blocking overlay dismissal!)
  let natureSystem = null;
  let pedSystem = null;
  let rooftopSystem = null;
  let streetSystem = null;
  let parkedCarsRegisteredInWorldPhysics = false;
  let detailsOn = true;
  let trafficOn = true;

  function handlePedKilled(info) {
    if (gtaGameplay && typeof gtaGameplay.awardCombatKill === "function") {
      gtaGameplay.awardCombatKill({
        weaponId: (info && info.weaponId) || "",
        dismembered: Boolean(info && info.dismembered),
        pos: info || null,
      });
    }
  }

  function mountPedestrianSystem(sys) {
    if (!sys || pedSystem === sys) return;
    pedSystem = sys;
    pedSystem.setVisible(false);
    lastPedsVisible = false;
    if (typeof pedSystem.setOnPedKilled === "function") {
      pedSystem.setOnPedKilled(handlePedKilled);
    }
    cityRoot.add(pedSystem.group);
    if (gtaWeapons && typeof gtaWeapons.setCallbacks === "function") {
      gtaWeapons.setCallbacks({ pedSystem });
    }
    pedSystem.update(0, simElapsed, 0, camera.position);
    updateCityStatsLine(pedSystem.count || 0);
    if (typeof pedSystem.whenReady === "function") {
      pedSystem
        .whenReady()
        .then(() => {
          if (
            window.__NYC_APP_BOOTED__ &&
            pedSystem === sys &&
            !isTabHidden &&
            !pedWarmDone &&
            typeof pedSystem.setWarmup === "function"
          ) {
            pedWarmDone = true;
            pedSystem.setWarmup(true, camera);
            pedPsoWarmFrames = 1;
          }
        })
        .catch(() => null);
    }
  }

  pedSystemPromise.then((sys) => {
    if (!sys) return;
    mountPedestrianSystem(sys);
  });
  const streetZoneCullEntries = []; // { mesh, minX, maxX, minZ, maxZ, cullDist, cullDistSq, origCastShadow, isTreeCanopy, isStreetFurniture, selfCulled, culledByZone }
  const rooftopShadowMeshes = [];

  function registerStreetZoneMeshes(rootGroup, isNatureGroup = false) {
    if (!rootGroup) return;
    const isStreetFurniture = !isNatureGroup;
    rootGroup.traverse((obj) => {
      if (!obj.isMesh) return;
      const name = obj.name || "";
      // Skip moving traffic/ferry instanced meshes AND 2-tier ParkTrees_Tile_* meshes
      // (treesAndTraffic.js owns NEAR/FAR LOD mutual exclusion & exact 1,350m street-level distance culling!)
      if (isNatureGroup && (name.startsWith("Traffic_") || name.startsWith("Ferry_") || name.startsWith("ParkTrees_"))) return;

      const ub = obj.userData?.bboxXZ;
      if (!ub) return;
      let minX = NaN, maxX = NaN, minZ = NaN, maxZ = NaN;
      if (Array.isArray(ub) && ub.length >= 4) {
        minX = ub[0]; maxX = ub[1]; minZ = ub[2]; maxZ = ub[3];
      } else if (Number.isFinite(ub.minX) && Number.isFinite(ub.maxX) && Number.isFinite(ub.minZ) && Number.isFinite(ub.maxZ)) {
        minX = ub.minX; maxX = ub.maxX; minZ = ub.minZ; maxZ = ub.maxZ;
      }
      if (!Number.isFinite(minX)) return;

      const selfCulled = Boolean(obj.userData?.selfCulled);
      const origCastShadow = Boolean(obj.castShadow);
      if (selfCulled && !origCastShadow) return; // Already tightly self-culled at 240/380/550m & casts no shadow

      const cullDist = Number.isFinite(obj.userData?.cullDist) ? obj.userData.cullDist : Infinity;
      const isTreeCanopy = name.includes("Canopies") || name.includes("ParkTrees_") || name.includes("AvenueTrees_");
      streetZoneCullEntries.push({
        mesh: obj,
        minX,
        maxX,
        minZ,
        maxZ,
        cullDist,
        cullDistSq: Number.isFinite(cullDist) ? cullDist * cullDist : Infinity,
        origCastShadow,
        isTreeCanopy,
        isStreetFurniture,
        selfCulled,
        culledByZone: false,
      });
    });
  }

  function registerShadowMeshList(rootGroup, targetArr) {
    if (!rootGroup) return;
    rootGroup.traverse((obj) => {
      if (obj.isMesh && obj.castShadow) {
        targetArr.push(obj);
      }
    });
  }

  // ---------- 5. Build 45,169 Building Spatial Picking Index & 89 Hero Catalog ----------
  const bldgIndex = new Float32Array(idxBuf); // [cx, cz, radius, baseY, topY, metaIdx] * N
  const bldgCount = Math.floor(bldgIndex.length / 6);

  const heroRecords = [];
  const heroByBin = new Map();
  const heroByKey = new Map();
  for (const h of HERO_CATALOG) {
    const p = latLonToLocal(h.lat, h.lon);
    const baseY = h.groupName === "Statue_of_Liberty" ? 1.5 : terrain.sample(p.x, p.z) + 0.44;
    const rec = {
      bin: h.bin,
      name: h.name,
      nameZh: h.nameZh,
      addr: h.addr,
      heightM: h.heightM,
      elevM: baseY,
      year: h.year,
      style: h.style,
      floors: h.floors,
      district: h.district,
      cx: p.x,
      cz: p.z,
      rad: h.rad,
      baseY,
      topY: baseY + h.heightM,
      aliases: h.aliases || [],
      isHero: true,
    };
    heroRecords.push(rec);
    if (h.bin > 0) heroByBin.set(h.bin, rec);
    if (Array.isArray(h.extraBins)) {
      for (const eb of h.extraBins) {
        if (eb > 0) heroByBin.set(eb, rec);
      }
    }
    heroByKey.set(h.heroName.toLowerCase(), rec);
    heroByKey.set(h.groupName.toLowerCase(), rec);
    if (h.aliases) {
      for (const al of h.aliases) heroByKey.set(al.toLowerCase(), rec);
    }
  }

  const bldgBins = bldgBinsBuf ? new Uint32Array(bldgBinsBuf) : null;
  let bldgMeta = null;
  let bldgMetaLoadPromise = null;
  function ensureBuildingMetaLoaded() {
    if (bldgMeta) return Promise.resolve(bldgMeta);
    if (!bldgMetaLoadPromise) {
      bldgMetaLoadPromise = fetch("/data/buildings_meta.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          bldgMeta = Array.isArray(json) ? json : null;
          if (bldgMeta && worldMapModal && typeof worldMapModal.setSearchData === "function") {
            worldMapModal.setSearchData({ heroCatalog: heroRecords, bldgIndex, bldgMeta });
          }
          if (bldgMeta && playerVehicle && typeof playerVehicle.setBuildingData === "function") {
            playerVehicle.setBuildingData(bldgIndex, bldgMeta, false);
          }
          return bldgMeta;
        })
        .catch(() => null);
    }
    return bldgMetaLoadPromise;
  }

  const pickGrid = new Map();
  const binToIndexSlot = new Map();
  for (let i = 0; i < bldgCount; i++) {
    const cx = bldgIndex[i * 6];
    const cz = bldgIndex[i * 6 + 1];
    const key = `${Math.floor(cx / 200)},${Math.floor(cz / 200)}`;
    if (!pickGrid.has(key)) pickGrid.set(key, []);
    pickGrid.get(key).push(i);
    const metaIdx = Math.round(bldgIndex[i * 6 + 5]);
    const bin = bldgBins ? bldgBins[metaIdx] : bldgMeta?.[metaIdx]?.[0];
    if (bin > 0 && !binToIndexSlot.has(bin)) binToIndexSlot.set(bin, i);
  }

  // ---------- 6. Playable 6-Car Tripo Driving Engine + WebAudio + Frameless Driving HUD ----------
  const isOnSurfaceRoadAsphalt = buildSurfaceRoadAsphaltIndex(trafficGraphRaw);
  const ZERO_HEADLIGHT_POS = new THREE.Vector3(0, -1000, 0);
  const DEFAULT_HEADLIGHT_DIR = new THREE.Vector3(0, 0, -1);
  const INACTIVE_AUDIO_TELEMETRY = Object.freeze({
    active: false,
    kmh: 0,
    rpm01: 0,
    throttle: 0,
    sirenOn: false,
    hornActive: false,
  });
  const FIFTH_42_FALLBACK = latLonToLocal(40.7532, -73.9813);

  const _groundSurfOut = {
    y: 0.28,
    surfaceY: 0.28,
    groundY: 0.0,
    onElevated: false,
    onElevatedDeck: false,
    isSidewalk: false,
    isBridge: false,
    deckName: "",
    type: "road",
  };
  const _combinedTrafficOut = {
    hit: false,
    pushX: 0,
    pushZ: 0,
    nx: 0,
    nz: 0,
    otherSpeed: 0,
    penetration: 0,
  };

  let gtaRadar = null;
  let minimalChrome = null;
  let radialWheel = null;
  let worldMapModal = null;
  let playerCharacter = null;
  let gtaSmartphone = null;
  let gtaHud = null;
  let parkedPlayerCar = null;
  let isPrimaryFireHeld = false;
  let lastC4DetonateTime = -10.0;
  const hijackedParkedSpots = [];

  const drivingAudio = createDrivingAudio();
  let drivingHud = null;

  // ---------- 6a. Real-Time Game-Ready Destructible Buildings Engine & Camera Trauma ----------
  let camTrauma = 0.0;
  let camTraumaApplied = false;
  let collapseShadowTimer = 0.0;
  let lastCollapseShadowMs = -1e9;
  const _camTraumaOffset = new THREE.Vector3();
  const _apiWorldPos = new THREE.Vector3();
  const _skyLookDir = new THREE.Vector3(0, 0, -1);
  let demolitionMode = false;

  function triggerCameraTrauma(amount = 0.45) {
    const eff = Number.isFinite(amount) ? Math.max(0, Math.min(1.0, amount)) : 0.45;
    if (eff <= 0.001) return;
    if (playerVehicle && playerVehicle.isActive() && typeof playerVehicle.addCameraShake === "function") {
      playerVehicle.addCameraShake(eff * 0.58);
    }
    if (playerCharacter && playerCharacter.isActive() && typeof playerCharacter.addCameraShake === "function") {
      playerCharacter.addCameraShake(eff * 0.72);
    }
    camTrauma = Math.min(1.0, camTrauma + eff);
  }

  const buildingDestruction = createBuildingDestructionSystem({
    buildingMat,
    buildingChunkMeshes,
    heroSystem,
    sampleTerrain: terrain.sample,
    audio: drivingAudio,
    onCameraShake: triggerCameraTrauma,
  });
  if (typeof buildingDestruction.setOnChunkDamaged === "function") {
    buildingDestruction.setOnChunkDamaged(upgradeBuildingChunkToDestructible);
  }
  scene.add(buildingDestruction.group);
  if (typeof buildingDestruction.setBuildingChunkMeshes === "function") {
    buildingDestruction.setBuildingChunkMeshes(buildingChunkMeshes);
  }
  if (typeof buildingDestruction.registerHeroLandmarks === "function") {
    buildingDestruction.registerHeroLandmarks(heroRecords, heroSystem.group);
  }
  const destructDataPromise =
    typeof buildingDestruction.loadDestructData === "function"
      ? buildingDestruction
          .loadDestructData("/data/buildings_destruct.bin", bldgIndex, bldgMeta)
          .then((res) => {
            if (typeof buildingDestruction.setBuildingChunkMeshes === "function") {
              buildingDestruction.setBuildingChunkMeshes(buildingChunkMeshes);
            }
            return res;
          })
          .catch((err) => {
            console.warn("Building destruct data load warning:", err);
            return null;
          })
      : Promise.resolve(null);

  // ---------- 6b. Zero-GC 1-DC Flying Exploding Police Cruiser Smoke & Spark Trail VFX ----------
  // Stays `visible = false` (0 idle DCs!) until a destroyed police cruiser launches/bounces/smolders.
  const MAX_WRECK_TRAIL = 96;
  const _wreckTrailArr = [];
  const _cruiserLaunchFxTime = new Map();
  const _wreckTrailTexData = new Uint8Array(64 * 64 * 4);
  for (let py = 0; py < 64; py++) {
    for (let px = 0; px < 64; px++) {
      const dx = (px + 0.5) / 32.0 - 1.0;
      const dy = (py + 0.5) / 32.0 - 1.0;
      const r = Math.hypot(dx, dy);
      const a = Math.max(0, 1.0 - r);
      const soft = a * a * (3.0 - 2.0 * a);
      const o = (py * 64 + px) * 4;
      _wreckTrailTexData[o] = 255;
      _wreckTrailTexData[o + 1] = 255;
      _wreckTrailTexData[o + 2] = 255;
      _wreckTrailTexData[o + 3] = Math.round(soft * 255);
    }
  }
  const wreckTrailTex = new THREE.DataTexture(_wreckTrailTexData, 64, 64, THREE.RGBAFormat);
  wreckTrailTex.needsUpdate = true;
  const wreckTrailGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const wreckTrailMat = new THREE.MeshBasicMaterial({
    map: wreckTrailTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const wreckTrailMesh = new THREE.InstancedMesh(wreckTrailGeo, wreckTrailMat, MAX_WRECK_TRAIL);
  wreckTrailMesh.name = "PursuitCruiser_WreckTrail_DC1";
  wreckTrailMesh.count = 0;
  wreckTrailMesh.visible = false;
  wreckTrailMesh.frustumCulled = false;
  wreckTrailMesh.castShadow = false;
  wreckTrailMesh.receiveShadow = false;
  wreckTrailMesh.renderOrder = 8;
  wreckTrailMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(wreckTrailMesh);

  const _wtPx = new Float32Array(MAX_WRECK_TRAIL);
  const _wtPy = new Float32Array(MAX_WRECK_TRAIL);
  const _wtPz = new Float32Array(MAX_WRECK_TRAIL);
  const _wtVx = new Float32Array(MAX_WRECK_TRAIL);
  const _wtVy = new Float32Array(MAX_WRECK_TRAIL);
  const _wtVz = new Float32Array(MAX_WRECK_TRAIL);
  const _wtAge = new Float32Array(MAX_WRECK_TRAIL);
  const _wtLife = new Float32Array(MAX_WRECK_TRAIL);
  const _wtS0 = new Float32Array(MAX_WRECK_TRAIL);
  const _wtS1 = new Float32Array(MAX_WRECK_TRAIL);
  const _wtKind = new Uint8Array(MAX_WRECK_TRAIL); // 0=fiery smoke, 1=bright spark
  const _wtMat4 = new THREE.Matrix4();
  const _wtPos = new THREE.Vector3();
  const _wtScale = new THREE.Vector3();
  const _wtCol = new THREE.Color();
  let wtCursor = 0;
  let wtActiveCount = 0;
  let wtEmitAccum = 0;
  let wtSeed = 1337;
  function wtRand() {
    wtSeed = (wtSeed * 1664525 + 1013904223) >>> 0;
    return wtSeed / 4294967296;
  }
  function spawnWreckPuff(x, y, z, vx, vy, vz, s0, s1, life, kind) {
    const i = wtCursor;
    wtCursor = (wtCursor + 1) % MAX_WRECK_TRAIL;
    _wtPx[i] = x;
    _wtPy[i] = y;
    _wtPz[i] = z;
    _wtVx[i] = vx;
    _wtVy[i] = vy;
    _wtVz[i] = vz;
    _wtAge[i] = 0;
    _wtLife[i] = life;
    _wtS0[i] = s0;
    _wtS1[i] = s1;
    _wtKind[i] = kind;
    if (wtActiveCount < MAX_WRECK_TRAIL) wtActiveCount++;
  }
  function stepWreckTrailVfx(dt) {
    if (natureSystem && typeof natureSystem.getAirborneWreckPositions === "function") {
      natureSystem.getAirborneWreckPositions(_wreckTrailArr);
      if (_wreckTrailArr.length > 0) {
        wtEmitAccum += dt;
        const shouldEmit = wtEmitAccum >= 0.032;
        if (shouldEmit) wtEmitAccum = 0;
        if (shouldEmit) {
          for (let k = 0; k < _wreckTrailArr.length; k++) {
            const w = _wreckTrailArr[k];
            if (!w || w.heightAboveGround <= 0.35) continue;
            // Crisp fiery smoke plume trailing flying cruiser
            spawnWreckPuff(
              w.x + (wtRand() - 0.5) * 0.9,
              w.y + 0.35 + (wtRand() - 0.5) * 0.5,
              w.z + (wtRand() - 0.5) * 0.9,
              (wtRand() - 0.5) * 1.8 - w.vx * 0.08,
              1.6 + wtRand() * 2.2,
              (wtRand() - 0.5) * 1.8 - w.vz * 0.08,
              1.1,
              3.4 + wtRand() * 1.1,
              0.72 + wtRand() * 0.45,
              0
            );
            // Glowing orange-gold spark ember
            spawnWreckPuff(
              w.x + (wtRand() - 0.5) * 0.7,
              w.y + 0.25 + wtRand() * 0.5,
              w.z + (wtRand() - 0.5) * 0.7,
              (wtRand() - 0.5) * 6.5 - w.vx * 0.14,
              1.2 + wtRand() * 4.2,
              (wtRand() - 0.5) * 6.5 - w.vz * 0.14,
              0.38,
              0.10,
              0.34 + wtRand() * 0.26,
              1
            );
          }
        }
      } else {
        wtEmitAccum = 0;
      }
    }
    if (wtActiveCount <= 0) {
      if (wreckTrailMesh.visible) {
        wreckTrailMesh.count = 0;
        wreckTrailMesh.visible = false;
      }
      return;
    }
    let alive = 0;
    const camQ = camera.quaternion;
    for (let i = 0; i < MAX_WRECK_TRAIL; i++) {
      const life = _wtLife[i];
      if (life <= 0) continue;
      const age = _wtAge[i] + dt;
      if (age >= life) {
        _wtLife[i] = 0;
        continue;
      }
      _wtAge[i] = age;
      const t = age / life;
      const kind = _wtKind[i];
      if (kind === 1) {
        _wtVy[i] -= 11.5 * dt;
      } else {
        _wtVx[i] *= Math.max(0, 1.0 - dt * 1.4);
        _wtVz[i] *= Math.max(0, 1.0 - dt * 1.4);
        _wtVy[i] += 1.2 * dt;
      }
      _wtPx[i] += _wtVx[i] * dt;
      _wtPy[i] += _wtVy[i] * dt;
      _wtPz[i] += _wtVz[i] * dt;
      const sz = (_wtS0[i] + (_wtS1[i] - _wtS0[i]) * t) * (kind === 0 ? 1.0 : Math.max(0.25, 1.0 - t));
      _wtPos.set(_wtPx[i], _wtPy[i], _wtPz[i]);
      _wtScale.set(sz, sz, 1.0);
      _wtMat4.compose(_wtPos, camQ, _wtScale);
      wreckTrailMesh.setMatrixAt(alive, _wtMat4);
      if (kind === 1) {
        _wtCol.setRGB(1.4 * (1.0 - 0.35 * t), 0.92 * (1.0 - 0.65 * t), 0.22 * (1.0 - t));
      } else if (t < 0.32) {
        const u = t / 0.32;
        _wtCol.setRGB(1.0 - u * 0.72, 0.56 - u * 0.36, 0.16 - u * 0.02);
      } else {
        const fade = Math.max(0.05, 1.0 - (t - 0.32) / 0.68);
        const s = 0.24 * fade;
        _wtCol.setRGB(s, s * 0.96, s * 0.92);
      }
      wreckTrailMesh.setColorAt(alive, _wtCol);
      alive++;
    }
    wtActiveCount = alive;
    wreckTrailMesh.count = alive;
    wreckTrailMesh.visible = alive > 0;
    if (alive > 0) {
      wreckTrailMesh.instanceMatrix.needsUpdate = true;
      if (wreckTrailMesh.instanceColor) wreckTrailMesh.instanceColor.needsUpdate = true;
    }
  }

  function handleCruiserWreckEvent(ev) {
    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.z)) return;
    const py = Number.isFinite(ev.y) ? ev.y : terrain.sample(ev.x, ev.z) + 0.9;
    if (ev.type === "launch") {
      const lastFx = _cruiserLaunchFxTime.get(ev.id) ?? -1e9;
      if (simElapsed - lastFx > 0.25) {
        _cruiserLaunchFxTime.set(ev.id, simElapsed);
        if (gtaWeapons && typeof gtaWeapons.triggerExplosionVfx === "function") {
          gtaWeapons.triggerExplosionVfx({ x: ev.x, y: py + 0.5, z: ev.z }, 5.5);
        }
        if (buildingDestruction && typeof buildingDestruction.triggerBlastFlash === "function") {
          buildingDestruction.triggerBlastFlash(ev.x, py + 0.9, ev.z, 54.0, 58.0, 0.28);
        }
        triggerCameraTrauma(0.60);
      }
      for (let i = 0; i < 8; i++) {
        spawnWreckPuff(
          ev.x + (wtRand() - 0.5) * 1.4,
          py + 0.6 + wtRand() * 0.9,
          ev.z + (wtRand() - 0.5) * 1.4,
          (wtRand() - 0.5) * 11.0,
          4.0 + wtRand() * 6.5,
          (wtRand() - 0.5) * 11.0,
          i < 3 ? 1.5 : 0.48,
          i < 3 ? 4.4 : 0.14,
          i < 3 ? 0.95 : 0.48,
          i < 3 ? 0 : 1
        );
      }
    } else if (ev.type === "bounce") {
      if (buildingDestruction && typeof buildingDestruction.triggerBlastFlash === "function") {
        buildingDestruction.triggerBlastFlash(ev.x, py + 0.5, ev.z, 36.0, 34.0, 0.22);
      }
      triggerCameraTrauma(0.35);
      for (let i = 0; i < 12; i++) {
        const isSmoke = i < 3;
        spawnWreckPuff(
          ev.x + (wtRand() - 0.5) * 1.2,
          py + 0.25 + wtRand() * 0.4,
          ev.z + (wtRand() - 0.5) * 1.2,
          (wtRand() - 0.5) * (isSmoke ? 4.5 : 13.0),
          (isSmoke ? 2.2 : 3.8) + wtRand() * (isSmoke ? 2.6 : 6.2),
          (wtRand() - 0.5) * (isSmoke ? 4.5 : 13.0),
          isSmoke ? 1.2 : 0.42,
          isSmoke ? 3.2 : 0.12,
          isSmoke ? 0.85 : 0.42,
          isSmoke ? 0 : 1
        );
      }
    }
  }

  function syncDamagedBuildingsUi() {
    if (!minimalChrome || typeof minimalChrome.setDamagedBuildingCount !== "function") return;
    const list =
      buildingDestruction && typeof buildingDestruction.getDestroyedBuildings === "function"
        ? buildingDestruction.getDestroyedBuildings()
        : [];
    minimalChrome.setDamagedBuildingCount(Array.isArray(list) ? list.length : 0);
  }

  const pendingHiddenRooftops = new Map();

  function hideRooftopPropsForBuilding(bin, src, minY = -Infinity) {
    if (
      bin == null ||
      !src ||
      !Number.isFinite(src.cx) ||
      !Number.isFinite(src.cz) ||
      !Number.isFinite(src.halfW) ||
      !Number.isFinite(src.halfD)
    ) {
      return;
    }
    const cosR = Number.isFinite(src.cosRot) ? src.cosRot : 1.0;
    const sinR = Number.isFinite(src.sinRot) ? src.sinRot : 0.0;
    const key = String(bin);
    const prev = pendingHiddenRooftops.get(key);
    const effMinY = prev ? Math.min(prev.minY, minY) : minY;
    pendingHiddenRooftops.set(key, {
      bin,
      cx: src.cx,
      cz: src.cz,
      halfW: src.halfW,
      halfD: src.halfD,
      cosRot: cosR,
      sinRot: sinR,
      minY: effMinY,
    });
    if (rooftopSystem && typeof rooftopSystem.hidePropsInFootprint === "function") {
      rooftopSystem.hidePropsInFootprint(bin, src.cx, src.cz, src.halfW, src.halfD, cosR, sinR, 2.5, effMinY);
    }
  }

  function hideStreetPropsForBuilding(bin, src) {
    if (!streetSystem || typeof streetSystem.hidePropsInFootprint !== "function" || !src) return;
    if (
      Number.isFinite(src.cx) &&
      Number.isFinite(src.cz) &&
      Number.isFinite(src.halfW) &&
      Number.isFinite(src.halfD)
    ) {
      const cosR = Number.isFinite(src.cosRot) ? src.cosRot : 1.0;
      const sinR = Number.isFinite(src.sinRot) ? src.sinRot : 0.0;
      streetSystem.hidePropsInFootprint(bin, src.cx, src.cz, src.halfW, src.halfD, cosR, sinR, 2.8);
    }
  }

  if (typeof buildingDestruction.onBuildingEvent === "function") {
    buildingDestruction.onBuildingEvent((ev) => {
      if (!ev) return;
      const fp = Number.isFinite(ev.cx) ? ev : ev.building;
      const isBaseCollapse = ev.isBaseCollapse !== false && ev.baseIntact !== true;
      if (ev.type === "section_toppling" || ev.type === "section_collapsed") {
        // Phase-14 Multi-Height Sectional Toppling: 30 Hz moving shadow for falling upper tower,
        // mission credit for major collapse, and 100% ground-floor storefront preservation!
        collapseShadowTimer = Math.max(collapseShadowTimer, 4.4);
        const cutY = Number.isFinite(ev.cutY) ? ev.cutY : Number.isFinite(ev.fractureY) ? ev.fractureY : -Infinity;
        hideRooftopPropsForBuilding(ev.bin, fp, Number.isFinite(cutY) ? cutY - 1.5 : -Infinity);
        if (gtaGameplay && typeof gtaGameplay.notifyBuildingDestroyed === "function") {
          gtaGameplay.notifyBuildingDestroyed(
            ev.bin,
            fp || ev,
            ev.type === "section_toppling" ? "toppling" : "collapsed"
          );
        }
      } else if (ev.type === "toppling") {
        collapseShadowTimer = Math.max(collapseShadowTimer, 4.4);
        hideRooftopPropsForBuilding(ev.bin, fp, -Infinity);
        if (isBaseCollapse) {
          hideStreetPropsForBuilding(ev.bin, fp);
        }
        if (gtaGameplay && typeof gtaGameplay.notifyBuildingDestroyed === "function") {
          gtaGameplay.notifyBuildingDestroyed(ev.bin, fp || ev, "toppling");
        }
      } else if (ev.type === "collapsed") {
        collapseShadowTimer = Math.max(collapseShadowTimer, 4.0);
        hideRooftopPropsForBuilding(ev.bin, fp, -Infinity);
        if (isBaseCollapse) {
          hideStreetPropsForBuilding(ev.bin, fp);
        }
        if (gtaGameplay && typeof gtaGameplay.notifyBuildingDestroyed === "function") {
          gtaGameplay.notifyBuildingDestroyed(ev.bin, fp || ev, "collapsed");
        }
      } else if (ev.type === "damaged" || ev.type === "breach") {
        // Phase-13/14: keep ground storefronts/awnings intact during localized facade hits!
        if (gtaGameplay && typeof gtaGameplay.notifyBuildingDestroyed === "function") {
          gtaGameplay.notifyBuildingDestroyed(ev.bin, fp || ev, "damaged");
        }
      } else if (ev.type === "restored") {
        if (ev.all) {
          collapseShadowTimer = 0.0;
          lastCollapseShadowMs = -1e9;
          pendingHiddenRooftops.clear();
          if (streetSystem && typeof streetSystem.restoreAllHiddenProps === "function") {
            streetSystem.restoreAllHiddenProps();
          }
          if (rooftopSystem && typeof rooftopSystem.restoreAllHiddenProps === "function") {
            rooftopSystem.restoreAllHiddenProps();
          }
        } else if (ev.bin != null) {
          pendingHiddenRooftops.delete(String(ev.bin));
          if (streetSystem && typeof streetSystem.restorePropsInFootprint === "function") {
            streetSystem.restorePropsInFootprint(ev.bin);
          }
          if (rooftopSystem && typeof rooftopSystem.restorePropsInFootprint === "function") {
            rooftopSystem.restorePropsInFootprint(ev.bin);
          }
        }
      }
      sky.invalidateShadows();
      forceShadowNow = true;
      syncDamagedBuildingsUi();
    });
  }

  let lastAudioUiSig = "";

  function syncBgmUiState() {
    if (typeof drivingAudio.getBgmState !== "function") return null;
    const bgmInfo = drivingAudio.getBgmState();
    if (drivingHud && typeof drivingHud.setBgmState === "function") {
      drivingHud.setBgmState(bgmInfo);
    }
    return bgmInfo;
  }

  function syncRadioUiState() {
    const info =
      typeof drivingAudio.getRadioState === "function"
        ? drivingAudio.getRadioState()
        : playerVehicle
          ? playerVehicle.getRadioInfo()
          : drivingAudio.getRadioInfo();
    if (info) {
      if (drivingHud && typeof drivingHud.setRadioState === "function") {
        drivingHud.setRadioState(info);
      }
      if (studioDrawer && typeof studioDrawer.setRadioInfo === "function") {
        studioDrawer.setRadioInfo(info);
      }
    }
    syncBgmUiState();
    return info;
  }

  function syncAudioUiIfChanged() {
    const r =
      typeof drivingAudio.getRadioState === "function"
        ? drivingAudio.getRadioState()
        : drivingAudio.getRadioInfo();
    const b = typeof drivingAudio.getBgmState === "function" ? drivingAudio.getBgmState() : null;
    const sig = `${r ? `${r.playing ? 1 : 0}:${r.enabled ? 1 : 0}:${r.trackIndex}:${r.trackCount}:${r.loading ? 1 : 0}:${r.trackTitle || r.title || ""}` : ""}|${b ? `${b.enabled ? 1 : 0}:${b.activeTrack}:${b.duckedByRadio ? 1 : 0}:${b.playing ? 1 : 0}` : ""}`;
    if (sig === lastAudioUiSig) return;
    lastAudioUiSig = sig;
    if (r) {
      if (drivingHud && typeof drivingHud.setRadioState === "function") drivingHud.setRadioState(r);
      if (studioDrawer && typeof studioDrawer.setRadioInfo === "function") studioDrawer.setRadioInfo(r);
    }
    if (b && drivingHud && typeof drivingHud.setBgmState === "function") {
      drivingHud.setBgmState(b);
    }
  }

  function handleToggleRadio() {
    drivingAudio.initOnGesture();
    const enabled =
      typeof drivingAudio.toggleRadio === "function"
        ? drivingAudio.toggleRadio()
        : playerVehicle
          ? playerVehicle.toggleRadio()
          : false;
    const info = syncRadioUiState();
    const trackTitle = info?.trackTitle || info?.title || "NYC Cruise FM";
    if (drivingHud && isDriving()) {
      drivingHud.triggerImpactToast({
        type: "radio",
        label: enabled ? `📻 电台开启 · ${trackTitle}` : "📻 电台已关闭",
        durationMs: 1600,
      });
    } else if (minimalChrome) {
      minimalChrome.showArrivalCard({
        eyebrow: "NYC CAR STEREO RADIO",
        title: enabled ? `📻 ${trackTitle}` : "📻 RADIO OFF",
        durationMs: 1600,
      });
    }
    return enabled;
  }

  function handleNextRadioTrack() {
    drivingAudio.initOnGesture();
    if (typeof drivingAudio.nextRadioTrack === "function") {
      drivingAudio.nextRadioTrack();
    }
    const info = syncRadioUiState();
    const trackTitle = info?.trackTitle || info?.title || "NYC Cruise FM";
    const trackPos =
      info && Number.isFinite(info.trackIndex) && Number.isFinite(info.trackCount) && info.trackCount > 0
        ? ` (${info.trackIndex + 1}/${info.trackCount})`
        : "";
    if (drivingHud && isDriving()) {
      drivingHud.triggerImpactToast({
        type: "radio",
        label: `⏭ 车载电台 · ${trackTitle}${trackPos}`,
        durationMs: 1800,
      });
    } else if (gtaHud) {
      gtaHud.showToast(`⏭ 车载电台 · ${trackTitle}${trackPos}`, "info", 1800);
    }
    return info;
  }

  function handleToggleBgm() {
    drivingAudio.initOnGesture();
    const enabled = typeof drivingAudio.toggleBgm === "function" ? drivingAudio.toggleBgm() : false;
    syncBgmUiState();
    if (drivingHud && isDriving()) {
      drivingHud.triggerImpactToast({
        type: "music",
        label: enabled ? "♫ 场景背景音乐 BGM 已开启" : "♫ 场景背景音乐 BGM 已静音",
        durationMs: 1500,
      });
    } else if (gtaHud) {
      gtaHud.showToast(enabled ? "♫ 场景背景音乐 BGM 已开启" : "♫ 场景背景音乐 BGM 已静音", "info", 1600);
    }
    return enabled;
  }

  async function handleImportRadioFiles(files) {
    if (!files) return null;
    drivingAudio.initOnGesture();
    const list = Array.isArray(files) ? files : files.length !== undefined ? Array.from(files) : [files];
    if (!list.length) return null;
    const res =
      typeof drivingAudio.addCustomRadioFiles === "function"
        ? await drivingAudio.addCustomRadioFiles(list)
        : await drivingAudio.loadCustomRadioFile(
            list[0],
            (list[0]?.name || "Flow Music").replace(/\.[^.]+$/, "").trim() || "Flow Music"
          );
    const info = syncRadioUiState();
    if (res && res.ok) {
      const count = Number.isFinite(res.addedCount) && res.addedCount > 0 ? res.addedCount : 1;
      const label = `🎵 已导入 ${count} 首车载电台曲目`;
      if (drivingHud && isDriving()) {
        drivingHud.triggerImpactToast({ type: "music", label, durationMs: 2400 });
      } else if (gtaHud) {
        gtaHud.showToast(label, "ok", 2400);
      } else if (minimalChrome) {
        minimalChrome.showArrivalCard({
          eyebrow: "NYC CAR RADIO IMPORTED",
          title: label,
          durationMs: 2400,
        });
      }
    } else if (drivingHud && isDriving()) {
      drivingHud.triggerImpactToast({
        type: "radio",
        label: "⚠️ 音频解码失败，请选用 MP3/WAV/OGG",
        cls: "is-warn",
        durationMs: 2000,
      });
    } else if (gtaHud) {
      gtaHud.showToast("⚠️ 音频解码失败，请选用 MP3/WAV/OGG", "warn", 2000);
    }
    return { res, info };
  }

  async function handleImportFlowMusic(file) {
    if (!file) return null;
    return handleImportRadioFiles([file]);
  }

  drivingHud = createDrivingHud({
    container: hudRoot,
    headingConvention: "posZ_ccw",
    initialVehicle: "taxi",
    initialCameraMode: "chase",
    initialMuted: false,
    initialRadioEnabled: drivingAudio.isRadioEnabled(),
    initialBgmEnabled:
      typeof drivingAudio.isBgmEnabled === "function" ? drivingAudio.isBgmEnabled() : true,
    onVehicleSelect: (id) => {
      if (playerVehicle) playerVehicle.setVehicleType(id);
    },
    onCameraCycle: (nextId) => {
      if (playerVehicle) playerVehicle.setCameraMode(nextId);
    },
    onMuteToggle: (isMuted) => {
      drivingAudio.setMuted(isMuted);
      syncBgmUiState();
    },
    onRadioToggle: () => {
      handleToggleRadio();
    },
    onRadioNext: () => {
      handleNextRadioTrack();
    },
    onRadioImportFiles: (files) => {
      handleImportRadioFiles(files);
    },
    onBgmToggle: () => handleToggleBgm(),
    onImportFlowMusic: (file) => {
      handleImportFlowMusic(file);
    },
    onResetToRoad: () => {
      if (playerVehicle) {
        playerVehicle.resetToNearestRoad();
        const tel = playerVehicle.getTelemetry();
        camCtrl.orbit.target.set(tel.x, tel.y, tel.z);
        drivingHud.update(tel);
        sky.invalidateShadows();
      }
    },
    onExitDriving: () => {
      exitDrivingMode();
    },
    onHeadlightsToggle: () => {
      if (playerVehicle) playerVehicle.toggleHeadlights();
    },
    onSirenToggle: () => {
      if (playerVehicle) {
        if (playerVehicle.getVehicleType() !== "police") {
          playerVehicle.setVehicleType("police");
          drivingHud.setVehicleType("police");
          if (radialWheel) radialWheel.setState({ vehicleType: "police" });
        }
        playerVehicle.toggleSiren();
      }
    },
  });

  // Vehicle PSOs are pre-warmed directly against the live HalfFloat postProcess target during boot;
  // NEVER call renderer.compile(scene, camera) mid-session (causes a ~3s synchronous D3D11 recompile!).
  function compileVehicleRigOnce() {}

  function sampleUnifiedSurface(x, z, currentY) {
    // Always reset zero-GC scratch tunnel/ceiling flags so exiting subway/tunnel never clamps street Y!
    _groundSurfOut.inTube = false;
    _groundSurfOut.ceilingY = Infinity;
    if (subwayDungeon && typeof subwayDungeon.sampleSubwaySurface === "function") {
      const sub = subwayDungeon.sampleSubwaySurface(x, z, currentY);
      if (sub && sub.onSubway && Number.isFinite(sub.y)) {
        _groundSurfOut.y = sub.y;
        _groundSurfOut.surfaceY = sub.y;
        _groundSurfOut.groundY = terrain.sample(x, z);
        _groundSurfOut.onElevated = false;
        _groundSurfOut.onElevatedDeck = false;
        _groundSurfOut.isSidewalk = false;
        _groundSurfOut.isBridge = false;
        _groundSurfOut.inTube = true;
        _groundSurfOut.ceilingY = sub.ceilingY;
        _groundSurfOut.deckName = "SUBWAY";
        _groundSurfOut.type = "subway";
        return _groundSurfOut;
      }
    }
    if (tunnelsSystem && typeof tunnelsSystem.sampleTunnelHeight === "function") {
      const tRes = tunnelsSystem.sampleTunnelHeight(x, z, currentY);
      if (tRes && tRes.onTunnel && Number.isFinite(tRes.y)) {
        _groundSurfOut.y = tRes.y;
        _groundSurfOut.surfaceY = tRes.y;
        _groundSurfOut.groundY = terrain.sample(x, z);
        _groundSurfOut.onElevated = false;
        _groundSurfOut.onElevatedDeck = false;
        _groundSurfOut.isSidewalk = false;
        _groundSurfOut.isBridge = false;
        _groundSurfOut.deckName = tRes.name || "TUNNEL";
        _groundSurfOut.type = tRes.inTube ? "tunnel" : "tunnel_ramp";
        return _groundSurfOut;
      }
    }
    if (elevatedHighways) {
      const elev = elevatedHighways.sampleElevatedSurface(x, z, currentY);
      if (elev) return elev;
    }
    const gy = terrain.sample(x, z);
    const onRoad = isOnSurfaceRoadAsphalt(x, z);
    const isSw = !onRoad && gy > 0.5;
    let sy = gy + (isSw ? 0.44 : 0.28);
    let sType = isSw ? "sidewalk" : "road";
    if (buildingDestruction && typeof buildingDestruction.sampleRubbleHeight === "function") {
      const rRes = buildingDestruction.sampleRubbleHeight(x, z);
      if (rRes && rRes.onRubble && Number.isFinite(rRes.y) && rRes.y > sy) {
        sy = rRes.y;
        sType = "rubble";
      }
    }
    _groundSurfOut.y = sy;
    _groundSurfOut.surfaceY = sy;
    _groundSurfOut.groundY = gy;
    _groundSurfOut.onElevated = false;
    _groundSurfOut.onElevatedDeck = false;
    _groundSurfOut.isSidewalk = sType === "sidewalk";
    _groundSurfOut.isBridge = false;
    _groundSurfOut.deckName = "";
    _groundSurfOut.type = sType;
    return _groundSurfOut;
  }

  playerVehicle = createPlayerVehicle({
    scene,
    camera,
    domElement: renderer.domElement,
    audio: drivingAudio,
    vehicleType: "taxi",
    cameraMode: "chase",
    active: false,
    sampleTerrain: terrain.sample,
    sampleSurface: sampleUnifiedSurface,
    collideViaductBarriers: (x, z, y, radius) =>
      elevatedHighways ? elevatedHighways.collideViaductBarriers(x, z, y, radius) : null,
    collideWorldProps: (carState) => {
      if (hijackedParkedSpots.length > 0 && carState) {
        const cx = carState.x;
        const cz = carState.z;
        for (let i = 0; i < hijackedParkedSpots.length; i += 2) {
          const dx = cx - hijackedParkedSpots[i];
          const dz = cz - hijackedParkedSpots[i + 1];
          if (dx * dx + dz * dz < 12.96) return null; // 3.6m grace radius over hijacked curbside car slot
        }
      }
      return worldPhysics.collidePlayerCar(carState);
    },
    onWorldEvent: (ev) => {
      if (!ev || !gtaGameplay) return;
      if (ev.type === "pedestrian") {
        // Phase-13: pedestrian vehicle bumps advance stats/missions ONLY (zero wanted crime!)
        gtaGameplay.notifyCombatHit(ev, true, "vehicle");
      } else if (ev.type === "building_collapse") {
        gtaGameplay.reportCrime(2, ev, "vehicle_building_collapse");
      }
      // Minor building wall rams (`ev.type === "building_ram"`) do NOT trigger wanted stars!
    },
    resolveTrafficCollisions: (carState) => {
      const aiHit = natureSystem ? natureSystem.interactWithPlayerCar(carState) : null;

      // Pedestrians interact directly here -> mirrors into carState._pedHit so playerVehicle.js
      // handles camera punch/hitKick, elastic FOV kick, and 1.5s bowling combo HUD ONCE (no double triggerHitKick!).
      if (pedSystem) {
        const pedRes = pedSystem.interactWithPlayerCar(carState);
        if (pedRes && pedRes.launchedCount > 0) {
          const pedImp = Math.max(
            0.28,
            Math.min(1.0, Number.isFinite(pedRes.intensity) ? pedRes.intensity : 0.7)
          );
          const spdKmh = Math.abs(
            (carState && Number.isFinite(carState.speed) ? carState.speed : 0) * 3.6
          );
          if (typeof drivingAudio.playPedSmackSfx === "function") {
            drivingAudio.playPedSmackSfx(pedImp);
          }
          if (gtaGameplay && typeof gtaGameplay.awardPedLaunch === "function") {
            gtaGameplay.awardPedLaunch({
              count: pedRes.launchedCount,
              intensity: pedImp,
              speedKmh: spdKmh,
              pos: { x: pedRes.x, y: pedRes.y, z: pedRes.z },
            });
          }
        }
      }

      // Parked cars are knockable/sliding via worldPhysics once registered -> NEVER double-collide statically!
      const parkHit =
        !parkedCarsRegisteredInWorldPhysics && streetSystem
          ? streetSystem.collideParkedCars(carState)
          : null;

      const h1 = Boolean(aiHit && aiHit.hit);
      const h2 = Boolean(parkHit && parkHit.hit);
      if (!h1 && !h2) return null;
      if (h1 && !h2) return aiHit;
      if (!h1 && h2) return parkHit;
      const px = (aiHit.pushX || 0) + (parkHit.pushX || 0);
      const pz = (aiHit.pushZ || 0) + (parkHit.pushZ || 0);
      const len = Math.hypot(px, pz);
      const useAi = (aiHit.penetration || 0) >= (parkHit.penetration || 0);
      _combinedTrafficOut.hit = true;
      _combinedTrafficOut.pushX = px;
      _combinedTrafficOut.pushZ = pz;
      _combinedTrafficOut.nx = len > 1e-5 ? px / len : (useAi ? aiHit.nx : parkHit.nx);
      _combinedTrafficOut.nz = len > 1e-5 ? pz / len : (useAi ? aiHit.nz : parkHit.nz);
      _combinedTrafficOut.otherSpeed = useAi ? (aiHit.otherSpeed || 0) : 0;
      _combinedTrafficOut.penetration = len;
      return _combinedTrafficOut;
    },
    buildingChunkMeshes,
    heroGroup: heroSystem.group,
    landMesh,
    buildingDestruction,
    trafficGraph: trafficGraphRaw,
    bldgIndex,
    bldgMeta,
    onVehicleChange: (id) => {
      drivingHud.setVehicleType(id);
      if (radialWheel) radialWheel.setState({ vehicleType: id });
      sky.invalidateShadows();
      if (playerVehicle && playerVehicle.isActive()) {
        compileVehicleRigOnce(id, playerVehicle.getRigSource(id));
      }
    },
    onModelLoaded: (id, source) => {
      sky.invalidateShadows();
      if (playerVehicle && playerVehicle.isActive() && playerVehicle.getVehicleType() === id) {
        compileVehicleRigOnce(id, source);
      }
    },
    onCameraModeChange: (m) => {
      drivingHud.setCameraMode(m);
      if (radialWheel) radialWheel.setState({ drivingCameraMode: m });
    },
  });
  if (tunnelsSystem && typeof playerVehicle.setTunnelAndWaterfrontSystem === "function") {
    playerVehicle.setTunnelAndWaterfrontSystem(tunnelsSystem);
  }
  if (typeof playerVehicle.setRoadCratersSystem === "function") {
    playerVehicle.setRoadCratersSystem(roadCraters);
  }

  const _tacColScratch = { hit: false, pushX: 0, pushZ: 0, nx: 0, nz: 0, maxPen: 0, isBuildingWall: false, hitX: 0, hitZ: 0 };
  const _tacColOut = { collided: false, x: 0, z: 0 };
  const resolveTacticalBuildingCollision = (x, z, radius = 1.6, y = 0) => {
    if (!playerVehicle || typeof playerVehicle.resolveCharacterCollision !== "function") return null;
    const hit = playerVehicle.resolveCharacterCollision(x, z, y, radius, _tacColScratch);
    if (!hit || !hit.hit) return null;
    _tacColOut.collided = true;
    _tacColOut.x = x + (hit.pushX || 0);
    _tacColOut.z = z + (hit.pushZ || 0);
    return _tacColOut;
  };

  tacticalUnits = createTacticalUnitsSystem({
    sampleTerrain: terrain.sample,
    roadCraters,
    buildingDestruction,
    resolveBuildingCollision: resolveTacticalBuildingCollision,
    triggerBlastAudio: () => {
      try {
        drivingAudio.initOnGesture();
        if (typeof drivingAudio.playExplosionSfx === "function") drivingAudio.playExplosionSfx(1.0);
      } catch (_) {}
    },
    playWeaponSfx: (kind, distM) => {
      try {
        if (typeof drivingAudio.playWeaponSound === "function") drivingAudio.playWeaponSound(kind, distM, 0.55);
      } catch (_) {}
    },
  });
  cityRoot.add(tacticalUnits.group);

  zombieHorde = createZombieHordeSystem({
    sampleTerrain: terrain.sample,
    resolveBuildingCollision: resolveTacticalBuildingCollision,
    roadCraters,
    buildingDestruction,
    triggerBlastAudio: () => {
      try {
        drivingAudio.initOnGesture();
        if (typeof drivingAudio.playExplosionSfx === "function") drivingAudio.playExplosionSfx(0.85);
      } catch (_) {}
    },
  });
  cityRoot.add(zombieHorde.group);
  tacticalUnits.setZombieHorde(zombieHorde);

  cityWarSim = createCityWarSim({
    sectors: crisisSectors.sectors,
    sampleTerrain: terrain.sample,
  });
  cityRoot.add(cityWarSim.group);

  fogOfWar = createFogOfWarSystem({
    sampleTerrain: terrain.sample,
  });
  cityRoot.add(fogOfWar.group);

  subwayDungeon = createSubwayDungeon({
    sampleTerrain: terrain.sample,
  });
  cityRoot.add(subwayDungeon.group);

  l4dInfectedPool = createL4DInfectedPool({
    sampleTerrain: terrain.sample,
    maxActors: isIntegratedGpu ? 10 : 16,
  });
  cityRoot.add(l4dInfectedPool.group);

  airdropSystem = createAirdropSystem({
    sampleTerrain: terrain.sample,
    zombieHorde,
    buildingDestruction,
    triggerBlastAudio: () => {
      try {
        drivingAudio.initOnGesture();
        if (typeof drivingAudio.playExplosionSfx === "function") drivingAudio.playExplosionSfx(0.9);
      } catch (_) {}
    },
  });
  cityRoot.add(airdropSystem.group);

  function toggleFlashlight(force = null) {
    flashlightOn = typeof force === "boolean" ? force : !flashlightOn;
    l4dFlashlight.intensity = flashlightOn ? 38.0 : 0.0;
    return { on: flashlightOn, intensity: l4dFlashlight.intensity, visible: l4dFlashlight.visible };
  }

  function requestAirdrop(type, wx, wz, opts = null) {
    if (!airdropSystem || !fogOfWar) return { ok: false, reason: "not_ready" };
    const clean =
      type === "airdrop_supply" ? "supply_crate"
        : type === "airdrop_humvee" ? "humvee"
        : type === "airdrop_tank" ? "tank"
        : type === "airdrop_gunship" ? "gunship"
        : type;
    const cost = AIRDROP_COSTS[clean] ?? 40;
    const econ = fogOfWar.getEconomyState();
    if (clean === "gunship" && !econ.gunshipUnlocked && !opts?.force) {
      fogOfWar.sendRadioMessage("指挥部", "AC-130 炮艇支援尚未解锁！请先光复【时代广场信标】。");
      return { ok: false, reason: "gunship_locked" };
    }
    if (!opts?.force && !fogOfWar.spendSP(cost)) {
      fogOfWar.sendRadioMessage("指挥部", `战略点不足（需要 ${cost} SP，当前 ${econ.strategicPoints} SP）。`);
      return { ok: false, reason: "insufficient_sp", cost, sp: econ.strategicPoints };
    }
    const labelMap = {
      supply_crate: "战术补给箱",
      humvee: "M1151 装甲越野车",
      tank: "M1A2 主战坦克",
      gunship: "AC-130 炮艇扫射",
    };
    const res = airdropSystem.requestAirdrop(clean, wx, wz, opts?.headingRad ?? -0.504);
    const cell = fogOfWar.worldToGridCell(wx, wz);
    fogOfWar.sendRadioMessage(
      "空军调度",
      clean === "gunship"
        ? `AC-130 炮艇已锁定方格 ${cell.code} 执行低空覆盖扫射！`
        : `运-20 已起飞飞往方格 ${cell.code}，即将空投【${labelMap[clean] || clean}】（半空开伞）！`,
      cell.code
    );
    return res;
  }

  function enterSubwayDungeon() {
    if (!subwayDungeon) return { ok: false, reason: "no_subway" };
    const sp = subwayDungeon.getSubwayPlatformSpawn();
    if (possessedMobileSquadIdx < 0 || !isOnFoot()) {
      enterMobileSquadPossession(0, "fps", { x: sp.x, y: sp.y, z: sp.z, yaw: 0 });
    } else {
      playerCharacter.enterMode(sp.x, sp.z, 0, sp.y);
      tacticalUnits?.setPossessedSquad(possessedMobileSquadIdx, { x: sp.x, y: sp.y, z: sp.z, yaw: 0 });
    }
    toggleFlashlight(true);
    const seed = subwayDungeon.getSeed();
    if (seed !== lastSubwayAmbushSeed && zombieHorde?.spawnSubwayAmbush) {
      lastSubwayAmbushSeed = seed;
      zombieHorde.spawnSubwayAmbush(subwayDungeon.getAmbushPoints());
    }
    subwayDungeon.setVisibleForContext({ x: sp.x, y: sp.y, z: sp.z }, false);
    fogOfWar?.sendRadioMessage("前线步兵 01", "已潜入苏豪随机地下地铁站，开启战术手电筒侦察补给箱！");
    return { ok: true, inSubway: true, seed, ...sp };
  }

  function boardNearestAirdropVehicle() {
    if (!airdropSystem || !isOnFoot()) return { ok: false, reason: "not_on_foot" };
    const st = playerCharacter.getState();
    const ld = airdropSystem.findNearestInteractiveDrop(st.x, st.z, 10.0);
    if (!ld || (ld.type !== "tank" && ld.type !== "humvee")) {
      return { ok: false, reason: "no_airdrop_vehicle" };
    }
    airdropSystem.claimDrop(ld.id);
    enterDrivingMode({
      vehicleType: ld.type,
      x: ld.x,
      y: ld.y,
      z: ld.z,
      heading: ld.yaw,
      cameraMode: "cockpit",
      crisisVehicle: true,
    });
    fogOfWar?.sendRadioMessage(
      "前线步兵 01",
      ld.type === "tank"
        ? "已进入空投 M1A2 坦克第一人称炮手舱！左键 120mm 主炮，右键同轴机枪。"
        : "已登乘空投 M1151 装甲越野车，准备突击！"
    );
    return { ok: true, vehicleType: ld.type, x: ld.x, y: ld.y, z: ld.z, cameraMode: playerVehicle.getCameraMode() };
  }

  function exitCrisisVehicle() {
    if (!isDriving() || !crisisVehicleMode) return { ok: false, reason: "not_in_crisis_vehicle" };
    const tel = playerVehicle.getTelemetry();
    const vType = playerVehicle.getVehicleType();
    const h = Number.isFinite(tel.headingRad) ? tel.headingRad : 0;
    const exitX = tel.x - Math.cos(h) * 3.2;
    const exitZ = tel.z + Math.sin(h) * 3.2;
    playerVehicle.parkOnStreet();
    if (airdropSystem) airdropSystem.reDropParkedVehicle(vType, tel.x, tel.z, h);
    crisisVehicleMode = false;
    playerVehicle.setActive(false);
    drivingHud.setVisible(false);
    updateStreetHeadlights(surfaceMaterials, ZERO_HEADLIGHT_POS, DEFAULT_HEADLIGHT_DIR, false);
    drivingAudio.update(INACTIVE_AUDIO_TELEMETRY, 1 / 60);
    return enterMobileSquadPossession(0, "fps", { x: exitX, z: exitZ, yaw: h });
  }

  function fireCrisisTankWeapon(isCoax = false) {
    if (!isDriving() || !crisisVehicleMode) return { ok: false, reason: "not_in_crisis_vehicle" };
    const nowMs = performance.now();
    const cdMs = isCoax ? 110 : 1800;
    if (isCoax) {
      if (nowMs - lastTankCoaxMs < cdMs) return { ok: false, reason: "cooldown" };
      lastTankCoaxMs = nowMs;
    } else {
      if (nowMs - lastTankHeMs < cdMs) return { ok: false, reason: "cooldown" };
      lastTankHeMs = nowMs;
    }
    try { drivingAudio.initOnGesture(); } catch (_) {}
    camera.getWorldDirection(_camForward);
    const sHit = raycastStaticBuildingsFiltered(camera.position, _camForward, 320);
    const _tankRay = new THREE.Ray(camera.position.clone(), _camForward.clone());
    const gHit = raycastTerrainGround(_tankRay, 320);
    const hitBldg = Boolean(sHit && sHit.hit && (!gHit || sHit.dist <= gHit.dist));
    const pt = hitBldg
      ? sHit.point.clone()
      : gHit?.point
        ? gHit.point.clone()
        : camera.position.clone().addScaledVector(_camForward, 85.0);
    if (zombieHorde?.applyBlastDamage) {
      zombieHorde.applyBlastDamage(pt.x, pt.z, isCoax ? 3.5 : 11.5, isCoax ? 85 : 320);
    }
    if (buildingDestruction?.triggerBlastFlash) {
      buildingDestruction.triggerBlastFlash(pt.x, pt.y + 1.0, pt.z, isCoax ? 18.0 : 68.0, isCoax ? 22.0 : 62.0, isCoax ? 0.1 : 0.34);
    }
    if (!isCoax) {
      if (roadCraters?.addCrater && !hitBldg) roadCraters.addCrater(pt.x, pt.z, 3.2);
      if (buildingDestruction?.damageAtPoint) {
        buildingDestruction.damageAtPoint(pt, { radius: 8.5, force: 110.0, type: "rpg" });
      }
      try { if (typeof drivingAudio.playExplosionSfx === "function") drivingAudio.playExplosionSfx(1.0); } catch (_) {}
      camTrauma = Math.min(1.0, camTrauma + 0.45);
      sky.invalidateShadows();
    } else {
      try { if (typeof drivingAudio.playWeaponSound === "function") drivingAudio.playWeaponSound("rifle", 2.0, 0.5); } catch (_) {}
    }
    return { ok: true, isCoax, hitBldg, x: +pt.x.toFixed(1), y: +pt.y.toFixed(1), z: +pt.z.toFixed(1) };
  }

  function enterMobileSquadPossession(squadIdx = 0, viewMode = "fps", spawnOverride = null) {
    const idx = Math.max(0, Math.min(2, squadIdx | 0));
    if (!tacticalUnits) return false;
    const states = tacticalUnits.getSquadStates();
    const sq = states[idx];
    if (!sq || sq.hp <= 0) return false;
    possessedMobileSquadIdx = idx;
    document.body.classList.add("nyc-crisis-possessed");
    if (gtaWeapons && typeof gtaWeapons.setCallbacks === "function") {
      gtaWeapons.setCallbacks({ zombieHorde });
    }
    if (gtaWeapons) {
      const ws = gtaWeapons.getWeaponState();
      if (!ws || ws.id === "fists") ManhattanGameAPI.selectWeapon(2); // rifle
    }
    if (playerCharacter && typeof playerCharacter.setViewMode === "function") {
      playerCharacter.setViewMode(viewMode === "tps" ? "tps" : "fps");
    }
    const sx = spawnOverride && Number.isFinite(spawnOverride.x) ? spawnOverride.x : sq.x;
    const sz = spawnOverride && Number.isFinite(spawnOverride.z) ? spawnOverride.z : sq.z;
    const syHint = spawnOverride && Number.isFinite(spawnOverride.y) ? spawnOverride.y : null;
    const sYaw = spawnOverride && Number.isFinite(spawnOverride.yaw) ? spawnOverride.yaw : (sq.yaw || 0);
    const st = enterCharacterMode({ x: sx, z: sz, yHint: syHint, yaw: sYaw });
    tacticalUnits.setPossessedSquad(idx, { x: st.x, y: st.y, z: st.z, yaw: st.camYaw ?? sYaw });
    tacticalUnits.selectSquad(idx, false);
    if (minimalChrome) minimalChrome.setMode("character");
    syncCrisisWorldIsolation();
    updateShadowCulling();
    return { ok: true, squadIdx: idx, viewMode: playerCharacter.getViewMode(), x: st.x, y: st.y, z: st.z };
  }

  function exitMobileSquadPossession() {
    let focusX = null;
    let focusZ = null;
    if (possessedMobileSquadIdx >= 0 && tacticalUnits) {
      const st = playerCharacter.getState();
      focusX = st.x;
      focusZ = st.z;
      tacticalUnits.setPossessedSquad(-1);
    }
    possessedMobileSquadIdx = -1;
    wasUndergroundSubway = false;
    document.body.classList.remove("nyc-crisis-possessed");
    if (isOnFoot()) exitCharacterMode("tactical");
    const s = crisisSectors.getSector(crisisSectors.getActiveSectorId());
    camCtrl.setTacticalPose(
      Number.isFinite(focusX) ? focusX : s.x,
      Number.isFinite(focusZ) ? focusZ : s.z,
      { yaw: s.yaw, pitch: s.pitch, span: s.span }
    );
    syncAllUiMode("tactical");
    syncCrisisWorldIsolation();
    updateShadowCulling();
    return true;
  }

  function assignEscortToSelectedMobile() {
    if (!tacticalUnits) return 0;
    const states = tacticalUnits.getSquadStates();
    let targetMob = states.findIndex((s) => s.isMobile && s.selected && s.hp > 0);
    if (targetMob < 0) targetMob = states.findIndex((s) => s.isMobile && s.hp > 0);
    if (targetMob < 0) return 0;
    let assigned = 0;
    const anyAiSel = states.some((s) => !s.isMobile && s.selected && s.hp > 0);
    for (const s of states) {
      if (s.isMobile || s.hp <= 0) continue;
      if (!anyAiSel || s.selected) {
        if (tacticalUnits.assignEscortTarget(s.idx, targetMob)) assigned++;
      }
    }
    return assigned;
  }

  function setTacticalOrder(nextOrder) {
    tacticalOrderMode = tacticalOrderMode === nextOrder ? "" : (nextOrder || "");
    if (tacticalOrderMode && demolitionMode) setDemolitionMode(false);
    if (tacticalHud) tacticalHud.setActiveOrder(tacticalOrderMode, demolitionMode);
  }

  function enterCrisisSector(sectorId, opts = {}) {
    // Persist outgoing active sector state before switching!
    const prevId = crisisSectors.getActiveSectorId();
    if (prevId && cityWarSim && zombieHorde && tacticalUnits) {
      cityWarSim.syncFromActiveSector(prevId, zombieHorde.getStats(), tacticalUnits);
    }
    if (possessedMobileSquadIdx >= 0) {
      tacticalUnits.setPossessedSquad(-1);
      possessedMobileSquadIdx = -1;
    wasUndergroundSubway = false;
    document.body.classList.remove("nyc-crisis-possessed");
    }
    const s = crisisSectors.activateSector(sectorId);
    if (isOnFoot()) exitCharacterMode("orbit");
    if (isDriving()) exitDrivingMode("orbit");
    if (worldMapModal && worldMapModal.isOpen()) worldMapModal.close();
    tacticalOrderMode = "";
    setTacticalPaused(false);
    if (tacticalHud) {
      tacticalHud.setActiveSector(s.id);
      tacticalHud.setActiveOrder("", false);
    }
    if (!opts.keepLighting) {
      setWeather(s.weather, false);
      setHour(s.hour, true);
    }
    tacticalUnits.deployToSector(s);
    if (zombieHorde) zombieHorde.resetForSector(s);
    // Restore persistent barricades, mines, aidStation, evacPoint & rescued count!
    if (cityWarSim) {
      const savedConstructs = cityWarSim.getActiveSectorConstructs(s.id);
      if (savedConstructs && tacticalUnits) {
        tacticalUnits.importSectorConstructs(savedConstructs);
      }
      const savedSec = cityWarSim.getSectorStates().find((st) => st.id === s.id);
      if (savedSec && zombieHorde && typeof zombieHorde.setRescuedCount === "function") {
        zombieHorde.setRescuedCount(savedSec.rescued || 0);
      }
    }
    if (typeof updateBuildingChunkStreaming === "function") {
      updateBuildingChunkStreaming(s.x, s.z, 120, simElapsed, true);
    }
    syncCrisisWorldIsolation();
    camCtrl.setTacticalPose(s.x, s.z, {
      yaw: s.yaw,
      pitch: s.pitch,
      span: s.span,
      atlas: Boolean(opts.atlas),
    });
    if (minimalChrome) {
      minimalChrome.setMode("tactical");
      minimalChrome.showArrivalCard({
        eyebrow: `${s.code} · ${s.threatZh} · ${s.missionTypeZh}`,
        title: s.nameZh,
        durationMs: 2800,
      });
    }
    lastRevealSwapFrame = -99;
    forceShadowNow = true;
    sky.invalidateShadows();
    return s;
  }

  const _xrayRayDir = new THREE.Vector3();
  const _xrayRayOut = { hit: false, dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), bin: null, isHero: false };
  let _lastRevealOccluded = false;
  function updateTacticalRevealChunks(forceReset = false) {
    const u = buildingMat.userData?.uniforms;
    const isTacActive = !forceReset && camCtrl.getMode() === "tactical" && !camCtrl.isTacticalAtlas();
    if (!isTacActive) {
      _lastRevealOccluded = false;
      if (u && u.uRevealCount) u.uRevealCount.value = 0;
      if (swappedTacticalChunks.size > 0) {
        for (const m of swappedTacticalChunks) {
          if (m && m.material === tacticalBuildingMat) m.material = buildingMat;
        }
        swappedTacticalChunks.clear();
      }
      return;
    }

    if (!tacticalMatReady) return;
    if (!tacticalBuildingMat) {
      tacticalBuildingMat = createTacticalBuildingMaterial(buildingMat);
    }
    const tf = camCtrl.getTacticalFocus();
    _revealFrameCount++;
    const moved = Math.hypot(tf.x - _lastRevealFocus.x, tf.z - _lastRevealFocus.z);
    if (_revealFrameCount - lastRevealSwapFrame < 6 && moved < 3.0) {
      if (!_lastRevealOccluded && u && u.uRevealCount) u.uRevealCount.value = 0;
      return;
    }
    lastRevealSwapFrame = _revealFrameCount;
    _lastRevealFocus.set(tf.x, tf.z);

    let revealCount = 0;
    let anyOccluded = false;
    if (u && u.uRevealCount && u.uRevealSpheres) {
      revealCount = tacticalUnits.getRevealPoints(u.uRevealSpheres.value, tf);
      if (revealCount > 0 && buildingDestruction && typeof buildingDestruction.raycastBuildings === "function") {
        const cx = camera.position.x;
        const cy = camera.position.y;
        const cz = camera.position.z;
        const spheres = u.uRevealSpheres.value;
        for (let i = 0; i < revealCount; i++) {
          const sp = spheres[i];
          const dx = sp.x - cx;
          const dy = sp.y + 1.8 - cy;
          const dz = sp.z - cz;
          const dist = Math.hypot(dx, dy, dz);
          if (dist > 4.0) {
            const inv = 1.0 / dist;
            _xrayRayDir.set(dx * inv, dy * inv, dz * inv);
            const hit = buildingDestruction.raycastBuildings(camera.position, _xrayRayDir, dist - 2.5, _xrayRayOut);
            if (hit && hit.hit) {
              anyOccluded = true;
              break;
            }
          }
        }
      }
      u.uRevealCount.value = anyOccluded ? revealCount : 0;
    }
    _lastRevealOccluded = anyOccluded;

    if (!anyOccluded) {
      if (swappedTacticalChunks.size > 0) {
        for (const m of swappedTacticalChunks) {
          if (m && m.material === tacticalBuildingMat) m.material = buildingMat;
        }
        swappedTacticalChunks.clear();
      }
      return;
    }

    // Swap ONLY nearest <= 2 building chunks within <= 165m to v18-xray (cuts discard overdraw 65%!)
    const candidates = [];
    for (let i = 0; i < buildingChunkMeshes.length; i++) {
      const m = buildingChunkMeshes[i];
      if (!m || !m.userData?.bboxXZ) continue;
      if (m.material === damagedBuildingMat) continue;
      const b = m.userData.bboxXZ;
      const dx = Math.max(b[0] - tf.x, 0, tf.x - b[1]);
      const dz = Math.max(b[2] - tf.z, 0, tf.z - b[3]);
      const dist = Math.hypot(dx, dz);
      if (dist <= 165) candidates.push({ m, dist });
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const keepSet = new Set();
    const maxXrayChunks = isIntegratedGpu ? 1 : 2;
    for (let i = 0; i < Math.min(maxXrayChunks, candidates.length); i++) {
      const m = candidates[i].m;
      keepSet.add(m);
      if (m.material !== tacticalBuildingMat) {
        m.material = tacticalBuildingMat;
        swappedTacticalChunks.add(m);
      }
    }
    for (const m of Array.from(swappedTacticalChunks)) {
      if (!keepSet.has(m)) {
        if (m.material === tacticalBuildingMat) m.material = buildingMat;
        swappedTacticalChunks.delete(m);
      }
    }
  }

  camCtrl.setOnTacticalRightClick((clientX, clientY) => {
    if (tacticalOrderMode) {
      setTacticalOrder("");
      return;
    }
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const gHit = raycastTerrainGround(raycaster.ray, 2500);
    if (gHit && gHit.point && tacticalUnits) {
      const zHit = zombieHorde?.pickZombieAtWorld?.(gHit.point.x, gHit.point.z, 5.5);
      if (zHit) tacticalUnits.issueFocusFire(zHit.idx, zHit.x, zHit.z);
      else tacticalUnits.issueMoveOrder(gHit.point.x, gHit.point.z);
    }
  });

  function isDriving() {
    return Boolean(playerVehicle && playerVehicle.isActive());
  }

  function isOnFoot() {
    return Boolean(playerCharacter && playerCharacter.isActive());
  }

  // ---------- 6b. Phase-12 GTA-5 Protagonist, 6-Weapon Ballistics & Gameplay Loop ----------
  // Zero-GC solid collision against BOTH Manhattan buildings (bypassing collapsed voxel lots) AND parked player car!
  function resolveProtagonistCollision(x, z, radius, y, out) {
    let hitAny = false;
    let pushX = 0;
    let pushZ = 0;
    let nx = 0;
    let nz = 0;

    if (subwayDungeon && typeof subwayDungeon.isPointInSubway === "function" && subwayDungeon.isPointInSubway(x, z, y)) {
      const sr = subwayDungeon.resolveSubwayCollision(x, z, y, radius);
      if (sr && sr.collided && out) {
        out.hit = true;
        out.pushX = sr.x - x;
        out.pushZ = sr.z - z;
        const d = Math.hypot(out.pushX, out.pushZ) || 1;
        out.nx = out.pushX / d;
        out.nz = out.pushZ / d;
        return out;
      }
      return null;
    }

    if (playerVehicle && typeof playerVehicle.resolveCharacterCollision === "function") {
      const bHit = playerVehicle.resolveCharacterCollision(x, z, y, radius, out);
      if (bHit && bHit.hit) {
        hitAny = true;
        pushX += bHit.pushX || 0;
        pushZ += bHit.pushZ || 0;
        nx = bHit.nx || 0;
        nz = bHit.nz || 0;
      }
    }

    // Solid OBB collision against the player's own Tripo car parked visibly on the street!
    if (playerVehicle && typeof playerVehicle.getParkedState === "function") {
      const ps = playerVehicle.getParkedState();
      if (ps && ps.parked) {
        const dx = (x + pushX) - ps.x;
        const dz = (z + pushZ) - ps.z;
        const dirX = Math.sin(ps.headingRad);
        const dirZ = Math.cos(ps.headingRad);
        const leftX = dirZ;
        const leftZ = -dirX;
        const localFwd = dx * dirX + dz * dirZ;
        const localLat = dx * leftX + dz * leftZ;
        const halfL = 2.48;
        const halfW = 1.04;
        const clampedFwd = Math.max(-halfL, Math.min(halfL, localFwd));
        const clampedLat = Math.max(-halfW, Math.min(halfW, localLat));
        const dFwd = localFwd - clampedFwd;
        const dLat = localLat - clampedLat;
        const distSq = dFwd * dFwd + dLat * dLat;
        if (distSq < radius * radius) {
          let pFwd = 0;
          let pLat = 0;
          if (distSq > 1e-6) {
            const d = Math.sqrt(distSq);
            const pen = radius - d;
            pFwd = (dFwd / d) * pen;
            pLat = (dLat / d) * pen;
          } else {
            const penFwd = halfL + radius - Math.abs(localFwd);
            const penLat = halfW + radius - Math.abs(localLat);
            if (penLat <= penFwd) pLat = (localLat >= 0 ? 1 : -1) * penLat;
            else pFwd = (localFwd >= 0 ? 1 : -1) * penFwd;
          }
          const cpx = dirX * pFwd + leftX * pLat;
          const cpz = dirZ * pFwd + leftZ * pLat;
          pushX += cpx;
          pushZ += cpz;
          const clen = Math.hypot(cpx, cpz);
          if (clen > 1e-5) {
            nx = cpx / clen;
            nz = cpz / clen;
          }
          hitAny = true;
        }
      }
    }

    if (hitAny && out) {
      out.hit = true;
      out.pushX = pushX;
      out.pushZ = pushZ;
      out.nx = nx;
      out.nz = nz;
      return out;
    }
    return null;
  }

  playerCharacter = createPlayerCharacter({
    scene,
    camera,
    domElement: renderer.domElement,
    autoLoad: false,
    sampleSurface: sampleUnifiedSurface,
    resolveCollision: resolveProtagonistCollision,
    sweepCameraArm: (ox, oz, dx, dz, maxD, camY, pad) =>
      playerVehicle && typeof playerVehicle.sweepCameraArm === "function"
        ? playerVehicle.sweepCameraArm(ox, oz, dx, dz, maxD, camY, pad)
        : maxD,
    tunnelsSystem,
    buildingDestruction,
  });

  // Zero-GC 2D-grid DDA + 3D OBB building raycaster (< 0.05ms) + finite-segment world-sphere culled Hero raycaster!
  const _weaponRaycaster = new THREE.Raycaster();
  const _staticHitOut = {
    hit: false,
    dist: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    kind: "building",
    bin: null,
  };
  const _bldgRayOut = {
    hit: false,
    dist: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    bin: null,
    isHero: false,
  };
  const _heroHitsScratch = [];
  const _heroRayTmpBox = new THREE.Box3();
  const _heroRayTmpSphere = new THREE.Sphere();
  let _heroRayMeshes = null;
  let _heroLandmarkBoxes = null;

  function buildHeroRayCache() {
    _heroRayMeshes = [];
    _heroLandmarkBoxes = [];
    if (!heroSystem || !heroSystem.group) return;
    heroSystem.group.updateMatrixWorld(true);

    const lmList = heroSystem.landmarks || heroSystem.group.userData?.landmarks;
    if (Array.isArray(lmList)) {
      for (let i = 0; i < lmList.length; i++) {
        const bb = lmList[i] && lmList[i].bbox;
        if (
          bb &&
          Number.isFinite(bb.minX) &&
          Number.isFinite(bb.maxX) &&
          Number.isFinite(bb.minY) &&
          Number.isFinite(bb.maxY) &&
          Number.isFinite(bb.minZ) &&
          Number.isFinite(bb.maxZ)
        ) {
          _heroLandmarkBoxes.push({
            minX: bb.minX - 0.5,
            minY: bb.minY - 0.5,
            minZ: bb.minZ - 0.5,
            maxX: bb.maxX + 0.5,
            maxY: bb.maxY + 0.5,
            maxZ: bb.maxZ + 0.5,
          });
        }
      }
    }

    heroSystem.group.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      _heroRayTmpBox.setFromObject(obj);
      let cx = 0;
      let cy = 0;
      let cz = 0;
      let r = 0;
      if (!_heroRayTmpBox.isEmpty()) {
        _heroRayTmpBox.getBoundingSphere(_heroRayTmpSphere);
        cx = _heroRayTmpSphere.center.x;
        cy = _heroRayTmpSphere.center.y;
        cz = _heroRayTmpSphere.center.z;
        r = _heroRayTmpSphere.radius + 0.25;
      } else {
        if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
        if (!obj.geometry.boundingSphere) return;
        _heroRayTmpSphere.copy(obj.geometry.boundingSphere).applyMatrix4(obj.matrixWorld);
        cx = _heroRayTmpSphere.center.x;
        cy = _heroRayTmpSphere.center.y;
        cz = _heroRayTmpSphere.center.z;
        r = _heroRayTmpSphere.radius + 0.25;
      }
      if (!(r > 0) || !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)) return;

      let bin = obj.userData?.heroBin ?? obj.userData?.bin ?? null;
      let inStreetDetails = false;
      let p = obj.parent;
      while (p && p !== heroSystem.group) {
        if (bin == null && (p.userData?.heroBin != null || p.userData?.bin != null)) {
          bin = p.userData?.heroBin ?? p.userData?.bin ?? null;
        }
        if (p.name === "Hero_Landmark_Street_Details") inStreetDetails = true;
        p = p.parent;
      }
      const isMergedZone =
        obj.raycast !== THREE.Mesh.prototype.raycast ||
        (typeof obj.name === "string" && obj.name.startsWith("HeroZone_"));
      const isZoneWide = isMergedZone || inStreetDetails || r > 260.0;
      _heroRayMeshes.push({
        mesh: obj,
        cx,
        cy,
        cz,
        r,
        rSq: r * r,
        bin,
        isZoneWide,
      });
    });
  }

  function isHeroMeshVisible(obj, stopRoot) {
    let cur = obj;
    while (cur && cur !== stopRoot) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return Boolean(!stopRoot || stopRoot.visible);
  }

  function raySegmentIntersectsSphere(ox, oy, oz, dx, dy, dz, tMin, tMax, cx, cy, cz, rSq) {
    const px = cx - ox;
    const py = cy - oy;
    const pz = cz - oz;
    let t = px * dx + py * dy + pz * dz;
    if (t < tMin) t = tMin;
    else if (t > tMax) t = tMax;
    const ex = ox + dx * t - cx;
    const ey = oy + dy * t - cy;
    const ez = oz + dz * t - cz;
    return ex * ex + ey * ey + ez * ez <= rSq;
  }

  function raySegmentIntersectsAABB(ox, oy, oz, dx, dy, dz, tMin, tMax, minX, minY, minZ, maxX, maxY, maxZ) {
    let t0 = tMin;
    let t1 = tMax;
    if (Math.abs(dx) < 1e-9) {
      if (ox < minX || ox > maxX) return false;
    } else {
      const inv = 1.0 / dx;
      let a = (minX - ox) * inv;
      let b = (maxX - ox) * inv;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return false;
    }
    if (Math.abs(dy) < 1e-9) {
      if (oy < minY || oy > maxY) return false;
    } else {
      const inv = 1.0 / dy;
      let a = (minY - oy) * inv;
      let b = (maxY - oy) * inv;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return false;
    }
    if (Math.abs(dz) < 1e-9) {
      if (oz < minZ || oz > maxZ) return false;
    } else {
      const inv = 1.0 / dz;
      let a = (minZ - oz) * inv;
      let b = (maxZ - oz) * inv;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return false;
    }
    return t1 >= tMin && t0 <= tMax;
  }

  function raycastStaticBuildingsFiltered(origin, dir, maxDist) {
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dLen = Math.hypot(dir.x, dir.y, dir.z);
    if (dLen < 1e-6 || !(maxDist > 0)) {
      _staticHitOut.hit = false;
      return null;
    }
    const invD = 1.0 / dLen;
    const dx = dir.x * invD;
    const dy = dir.y * invD;
    const dz = dir.z * invD;

    let bestDist = maxDist;
    let found = false;

    // 1. Ultra-fast (< 0.05ms) 2D-grid DDA + exact 3D Ray-vs-OBB building raycast across all 44,537 Manhattan buildings
    //    (honors isPointInBreachHole pass-through & skips collapsed footprints with 0 per-call GC!)
    if (buildingDestruction && typeof buildingDestruction.raycastBuildings === "function") {
      const bHit = buildingDestruction.raycastBuildings(origin, dir, bestDist, _bldgRayOut);
      if (bHit && bHit.hit && bHit.dist >= 0.0 && bHit.dist < bestDist) {
        bestDist = bHit.dist;
        _staticHitOut.hit = true;
        _staticHitOut.dist = bHit.dist;
        _staticHitOut.point.copy(bHit.point);
        _staticHitOut.normal.copy(bHit.normal);
        _staticHitOut.kind = bHit.isHero ? "hero" : "building";
        _staticHitOut.bin = bHit.bin || null;
        found = true;
      }
    }

    // 2. Finite ray-segment [0, bestDist] culled Hero Landmark mesh check (0 meshes tested when segment misses hero landmarks!)
    if (heroSystem && heroSystem.group && heroSystem.group.visible) {
      if (!_heroRayMeshes) buildHeroRayCache();
      let anyLandmarkHit = _heroLandmarkBoxes.length === 0;
      if (!anyLandmarkHit) {
        for (let i = 0, len = _heroLandmarkBoxes.length; i < len; i++) {
          const lb = _heroLandmarkBoxes[i];
          if (
            raySegmentIntersectsAABB(
              ox, oy, oz, dx, dy, dz,
              0.0, bestDist,
              lb.minX, lb.minY, lb.minZ, lb.maxX, lb.maxY, lb.maxZ
            )
          ) {
            anyLandmarkHit = true;
            break;
          }
        }
      }

      if (_heroRayMeshes.length > 0) {
        _weaponRaycaster.ray.origin.set(ox, oy, oz);
        _weaponRaycaster.ray.direction.set(dx, dy, dz);
        _weaponRaycaster.near = 0.01;
        for (let i = 0, len = _heroRayMeshes.length; i < len; i++) {
          const entry = _heroRayMeshes[i];
          if (entry.isZoneWide && !anyLandmarkHit) continue;
          if (!isHeroMeshVisible(entry.mesh, heroSystem.group)) continue;
          if (
            !raySegmentIntersectsSphere(
              ox, oy, oz, dx, dy, dz,
              0.0, bestDist,
              entry.cx, entry.cy, entry.cz, entry.rSq
            )
          ) {
            continue;
          }
          _weaponRaycaster.far = bestDist;
          _heroHitsScratch.length = 0;
          _weaponRaycaster.intersectObject(entry.mesh, false, _heroHitsScratch);
          for (let j = 0; j < _heroHitsScratch.length; j++) {
            const h = _heroHitsScratch[j];
            if (h.distance >= bestDist) break;
            const p = h.point;
            const skipBreach =
              buildingDestruction &&
              typeof buildingDestruction.isPointInBreachHole === "function" &&
              buildingDestruction.isPointInBreachHole(p);
            const skipCol =
              !skipBreach &&
              buildingDestruction &&
              typeof buildingDestruction.isPointInCollapsedFootprint === "function" &&
              buildingDestruction.isPointInCollapsedFootprint(p.x, p.z, 0.0);
            if (skipBreach || skipCol) continue;
            bestDist = h.distance;
            _staticHitOut.hit = true;
            _staticHitOut.dist = h.distance;
            _staticHitOut.point.copy(p);
            if (h.normal) _staticHitOut.normal.copy(h.normal);
            else if (h.face && h.face.normal) _staticHitOut.normal.copy(h.face.normal);
            else _staticHitOut.normal.set(-dx, -dy, -dz);
            _staticHitOut.kind = "hero";
            _staticHitOut.bin = h.object?.userData?.heroBin ?? h.object?.userData?.bin ?? entry.bin;
            found = true;
            break;
          }
        }
      }
    }

    if (!found) _staticHitOut.hit = false;
    return found ? _staticHitOut : null;
  }

  let pursuitUnitsRef = null;
  const _pursuitPrevAlive = [false, false];
  const _pursuitAwardedUntil = [-1e9, -1e9];

  function syncHudAmmoSnapshotNow() {
    if (!gtaHud || !gtaGameplay || !gtaWeapons) return;
    const gp = gtaGameplay.getState();
    const ws = gtaWeapons.getWeaponState();
    if (!gp || !ws) return;
    const cs = playerCharacter ? playerCharacter.getState() : null;
    gtaHud.update({
      dt: 1 / 60,
      cash: gp.cash,
      totalIncomePerCycle: gp.totalIncomePerCycle,
      wantedStars: gp.wantedStars,
      isEvading: gp.isEvading,
      evadeProgress01: gp.evadeProgress01,
      characterActive: isOnFoot(),
      phoneOpen: Boolean(gtaSmartphone && gtaSmartphone.isOpen()),
      weapon: {
        id: ws.id,
        nameZh: ws.name,
        ammo: ws.ammo,
        reserve: ws.reserve,
        magSize: ws.magSize,
        reserveMax: ws.reserveMax,
        isReloading: Boolean(ws.reloading),
        plantedC4Count: ws.plantedC4Count || 0,
      },
      isAiming: Boolean(isOnFoot() && cs && cs.isAiming),
      isSprinting: Boolean(isOnFoot() && cs && cs.isSprinting),
      activeMission: gp.activeMission,
      hp: cs ? cs.hp : 100,
      armor: cs ? cs.armor : 100,
      combo: gp.combo || 0,
      comboTimer01: gp.comboTimer01 || 0,
      comboMultiplier: gp.comboMultiplier || 1.0,
      comboTierLabel: gp.comboTierLabel || "",
      suppressCashDelta: true,
    });
  }

  function applyAmmoRefillOpts(overcharge = false) {
    if (!gtaWeapons || typeof gtaWeapons.refillAllAmmo !== "function") return null;
    const ov = Boolean(overcharge);
    return gtaWeapons.refillAllAmmo({
      overcharge: ov,
      bonusRpg: ov ? 4 : 0,
      bonusC4: ov ? 3 : 0,
    });
  }

  function syncOwnedUpgrades(upgradesState, isNewUnlock = false) {
    if (!upgradesState || typeof upgradesState !== "object") return;
    if (gtaWeapons && typeof gtaWeapons.setWeaponUpgrades === "function") {
      gtaWeapons.setWeaponUpgrades({ mk2: Boolean(upgradesState.mk2_weapons) });
    }
    if (playerVehicle && typeof playerVehicle.setVehicleUpgrades === "function") {
      playerVehicle.setVehicleUpgrades({
        nitroMk2: Boolean(upgradesState.nitro_mk2),
        armorMk2: Boolean(upgradesState.armor_mk2),
        vipTuning: Boolean(upgradesState.vip_garage),
      });
      if (isNewUnlock && (upgradesState.armor_mk2 || upgradesState.vip_garage) && typeof playerVehicle.repairVehicle === "function") {
        playerVehicle.repairVehicle();
      }
    }
    if (upgradesState.armor_mk2 && playerCharacter) {
      if (isNewUnlock && typeof playerCharacter.healFull === "function") {
        playerCharacter.healFull();
      } else if (typeof playerCharacter.setArmor === "function") {
        playerCharacter.setArmor(100);
      }
    }
    syncHudAmmoSnapshotNow();
  }

  function triggerDestroyedCruiserFxAndBounty(p, slotIdx = -1, source = "combat") {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return false;
    let cruiserId = p.id != null ? p.id : null;
    if (Number.isInteger(slotIdx) && slotIdx >= 0 && slotIdx < _pursuitAwardedUntil.length) {
      if (simElapsed < _pursuitAwardedUntil[slotIdx]) return false;
      _pursuitAwardedUntil[slotIdx] = simElapsed + 10.0;
      _pursuitPrevAlive[slotIdx] = false;
      cruiserId = -100 - slotIdx;
    }
    const lastLaunchFx = cruiserId != null ? (_cruiserLaunchFxTime.get(cruiserId) ?? -1e9) : -1e9;
    const launchVfxAlreadyFired = simElapsed - lastLaunchFx <= 0.25;
    if (cruiserId != null) {
      _cruiserLaunchFxTime.set(cruiserId, simElapsed);
    }
    const py = Number.isFinite(p.y) ? p.y : terrain.sample(p.x, p.z) + 0.9;
    if (!launchVfxAlreadyFired) {
      if (gtaWeapons && typeof gtaWeapons.triggerExplosionVfx === "function") {
        gtaWeapons.triggerExplosionVfx({ x: p.x, y: py, z: p.z }, 7.5);
      }
      if (buildingDestruction && typeof buildingDestruction.triggerBlastFlash === "function") {
        buildingDestruction.triggerBlastFlash(p.x, py + 0.8, p.z, 58.0, 62.0, 0.30);
      }
      if (typeof drivingAudio.playExplosionSfx === "function") {
        drivingAudio.playExplosionSfx({ x: p.x, y: py, z: p.z }, 1.0);
      } else if (typeof drivingAudio.playWeaponSound === "function") {
        const distM =
          camera && camera.position
            ? Math.hypot(p.x - camera.position.x, py - camera.position.y, p.z - camera.position.z)
            : 12.0;
        drivingAudio.playWeaponSound("car_explode", distM, 1.0);
      }
    }
    if (gtaGameplay && typeof gtaGameplay.awardPoliceBounty === "function") {
      gtaGameplay.awardPoliceBounty({ count: 1, pos: { x: p.x, y: py, z: p.z }, source });
    }
    return true;
  }

  function sweepPursuitCruiserDestructions(source = "combat") {
    const units = pursuitUnitsRef;
    if (!Array.isArray(units)) return 0;
    let awarded = 0;
    for (let k = 0; k < units.length && k < _pursuitPrevAlive.length; k++) {
      const u = units[k];
      if (!u) continue;
      const isAliveNow = Boolean(u.active && u.disabledTimer <= 0 && u.hp > 0);
      const isFreshlyDestroyed = Boolean(
        u.active &&
          u.disabledTimer > 0 &&
          u.hp <= 0 &&
          (_pursuitPrevAlive[k] || u.disabledTimer >= 13.0)
      );
      if (isFreshlyDestroyed) {
        if (triggerDestroyedCruiserFxAndBounty({ x: u.x, y: u.y + 0.9, z: u.z }, k, source)) {
          awarded++;
        }
      }
      _pursuitPrevAlive[k] = isAliveNow;
    }
    return awarded;
  }

  gtaGameplay = createGtaGameplay({
    sampleTerrainY: terrain.sample,
    sampleTerrain: terrain.sample,
    onDeliverVehicle: (vehicleId) => {
      if (isDriving()) {
        playerVehicle.setVehicleType(vehicleId);
        if (typeof playerVehicle.repairVehicle === "function") playerVehicle.repairVehicle();
        drivingHud.setVehicleType(playerVehicle.getVehicleType());
        if (radialWheel) radialWheel.setState({ vehicleType: playerVehicle.getVehicleType() });
      } else if (isOnFoot()) {
        const cs = playerCharacter.getState();
        playerVehicle.setVehicleType(vehicleId);
        if (typeof playerVehicle.repairVehicle === "function") playerVehicle.repairVehicle();
        playerVehicle.resetToNearestRoad(cs.x + Math.sin(cs.yaw) * 4.5, cs.z + Math.cos(cs.yaw) * 4.5);
        parkedPlayerCar = playerVehicle.parkOnStreet();
        sky.invalidateShadows();
        forceShadowNow = true;
      } else {
        enterDrivingMode({ vehicleType: vehicleId });
      }
    },
    onRefillAmmoArmor: () => {
      applyAmmoRefillOpts(false);
      if (playerCharacter) playerCharacter.healFull();
      syncHudAmmoSnapshotNow();
    },
    onAmmoRefillRequested: (info) => {
      const doAmmo = !info || info.freeAmmo !== false;
      if (doAmmo) {
        applyAmmoRefillOpts(Boolean(info && (info.overcharge || info.overchargeAmmo)));
      }
      if (info && info.freeArmor && playerCharacter) {
        if (typeof playerCharacter.healFull === "function") {
          playerCharacter.healFull();
        } else if (typeof playerCharacter.setArmor === "function") {
          playerCharacter.setArmor(100);
        }
      }
      if (info && info.freeArmor && playerVehicle && typeof playerVehicle.repairVehicle === "function") {
        playerVehicle.repairVehicle();
      }
      syncHudAmmoSnapshotNow();
      if (!info?.fromCrate && !info?.fromUpgrade) {
        drivingAudio.initOnGesture();
        if (typeof drivingAudio.playWeaponSound === "function") {
          drivingAudio.playWeaponSound("c4_beep", 3.0, 0.38);
        }
      }
    },
    onUpgradesChanged: (upgradesState) => {
      syncOwnedUpgrades(upgradesState, true);
    },
    onCrateOpen: (reveal) => {
      if (gtaHud && typeof gtaHud.showCrateReveal === "function") {
        gtaHud.showCrateReveal(reveal);
      }
      if (reveal && (reveal.freeAmmo || reveal.overchargeAmmo)) {
        applyAmmoRefillOpts(Boolean(reveal.overchargeAmmo));
      }
      if (reveal && reveal.freeArmor && playerCharacter) {
        if (typeof playerCharacter.healFull === "function") {
          playerCharacter.healFull();
        } else if (typeof playerCharacter.setArmor === "function") {
          playerCharacter.setArmor(100);
        }
      }
      syncHudAmmoSnapshotNow();
    },
    onCrateOrUnlockAudio: (kind, meta) => {
      drivingAudio.initOnGesture();
      if (kind === "crate" && typeof drivingAudio.playCrateOpenSfx === "function") {
        drivingAudio.playCrateOpenSfx((meta && meta.rarity) || "standard");
      } else if (kind === "unlock" && typeof drivingAudio.playUnlockSfx === "function") {
        drivingAudio.playUnlockSfx((meta && meta.rarity) || "rare");
      }
    },
    onPositiveFeedback: (ev) => {
      // Note: gtaHud already auto-subscribes to gameplay "positive_feedback" events
      // (shows golden mid-left pill, hit flash & gold cash delta — avoid double-rendering!).
      if (ev && typeof drivingAudio.playKillConfirmSfx === "function") {
        drivingAudio.playKillConfirmSfx(ev.combo || 1);
      }
    },
    onRestoreBuildings: () => {
      ManhattanGameAPI.restoreAll();
    },
  });
  scene.add(gtaGameplay.group);

  // Wire Phase-15 Building Topple $5,000 Bounty
  if (buildingDestruction && typeof buildingDestruction.setOnBuildingToppled === "function") {
    buildingDestruction.setOnBuildingToppled((info) => {
      if (gtaGameplay && typeof gtaGameplay.reportBuildingToppled === "function") {
        gtaGameplay.reportBuildingToppled(info);
      }
    });
  }

  gtaWeapons = createGtaWeapons({
    scene,
    camera,
    buildingDestruction,
    raycastStaticBuildings: raycastStaticBuildingsFiltered,
    buildingChunkMeshes,
    heroGroup: heroSystem.group,
    pedSystem,
    zombieHorde,
    natureSystem,
    sampleSurface: sampleUnifiedSurface,
    audio: drivingAudio,
    onCameraShake: (amt) => triggerCameraTrauma(amt),
    onCrimeCommitted: (severity, pos, type) => {
      if (gtaGameplay) gtaGameplay.reportCrime(severity, pos, type);
    },
    onExplosionDamage: (pos, radius, dmg, source) => {
      if (natureSystem && typeof natureSystem.damagePursuitAt === "function") {
        const res = natureSystem.damagePursuitAt(pos, radius, dmg);
        if (res && res.destroyed > 0 && Array.isArray(res.positions)) {
          for (let i = 0; i < res.positions.length; i++) {
            const p = res.positions[i];
            const slotIdx = typeof p.id === "number" && p.id <= -100 ? -100 - p.id : -1;
            triggerDestroyedCruiserFxAndBounty(p, slotIdx, source || "explosion");
          }
        }
      }
      // Catch any cruiser already flipped to destroyed inside applyBlastDamageToVehicles()
      sweepPursuitCruiserDestructions(source || "explosion");
    },
    onHitMarker: (info) => {
      if (gtaHud) gtaHud.triggerHitMarker(Boolean(info && info.killed));
      if (gtaGameplay && info && info.kind === "ped") {
        gtaGameplay.notifyCombatHit(info.point || null, Boolean(info.killed), info.weaponId || "");
      }
      if (info && info.kind === "vehicle") {
        sweepPursuitCruiserDestructions(info.weaponId || "firearm");
      } else if (
        natureSystem &&
        typeof natureSystem.damagePursuitAt === "function" &&
        info &&
        info.point &&
        info.kind !== "ped" &&
        (info.weaponId === "pistol" || info.weaponId === "rifle" || info.weaponId === "shotgun")
      ) {
        const bulletDmg = info.weaponId === "shotgun" ? 36 : info.weaponId === "rifle" ? 24 : 26;
        const pRes = natureSystem.damagePursuitAt(info.point, 2.2, bulletDmg);
        if (pRes && pRes.destroyed > 0 && Array.isArray(pRes.positions)) {
          for (let i = 0; i < pRes.positions.length; i++) {
            const p = pRes.positions[i];
            const slotIdx = typeof p.id === "number" && p.id <= -100 ? -100 - p.id : -1;
            triggerDestroyedCruiserFxAndBounty(p, slotIdx, info.weaponId);
          }
        }
      }
    },
    onWeaponChange: (ws, stateObj) => {
      const id = typeof ws === "string" ? ws : (ws && ws.id) || (stateObj && stateObj.id);
      if (playerCharacter && id) {
        playerCharacter.setWeapon(id);
      }
    },
    onWeaponFire: (info) => {
      if (playerCharacter && info) {
        playerCharacter.triggerFireFeedback(info.weaponId, info.recoilPitch || 0.02);
      }
      if (gtaHud && info) {
        gtaHud.triggerRecoil((info.recoilPitch || 0.02) * 140);
      }
      if (gtaGameplay && info) {
        gtaGameplay.notifyWeaponFire(info.origin || null, info.weaponId || "");
      }
    },
    onExplosion: (info) => {
      sky.invalidateShadows();
      forceShadowNow = true;
      syncDamagedBuildingsUi();
      if (gtaGameplay && info) {
        gtaGameplay.notifyWeaponFire(info.pos || null, info.weaponType || "rpg");
      }
    },
  });
  // Default equipped firearm on Protagonist entry (all 6 slots 1..6 selectable anytime!)
  gtaWeapons.selectWeapon("pistol");
  playerCharacter.setWeapon("pistol");
  // Immediately sync any persisted Phase-15 upgrades loaded from localStorage on boot!
  if (gtaGameplay && typeof gtaGameplay.getUpgradesState === "function") {
    syncOwnedUpgrades(gtaGameplay.getUpgradesState(), false);
  }

  // ---------- 7. 1:1 3D Distance Ruler Visuals ----------
  const rulerGroup = new THREE.Group();
  scene.add(rulerGroup);
  let rulerActive = false;
  let rulerPoints = [];
  const rulerBanner = document.getElementById("ruler-banner");
  const rulerTextEl = document.getElementById("ruler-text");

  function clearRuler() {
    rulerPoints = [];
    while (rulerGroup.children.length) rulerGroup.remove(rulerGroup.children[0]);
    if (rulerTextEl) rulerTextEl.textContent = "1:1 测距模式：点击城市任意第一处位置...";
  }

  function addRulerPoint(pt) {
    if (rulerPoints.length >= 2) clearRuler();
    rulerPoints.push(pt.clone());
    const pin = new THREE.Mesh(
      new THREE.SphereGeometry(2.8, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xf6b85b })
    );
    pin.position.copy(pt);
    rulerGroup.add(pin);

    if (rulerPoints.length === 1) {
      if (rulerTextEl) rulerTextEl.textContent = "已标定起点 A — 请点击终点 B 测量 1:1 真实距离...";
    } else if (rulerPoints.length === 2) {
      const a = rulerPoints[0];
      const b = rulerPoints[1];
      const lineGeo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf6b85b }));
      rulerGroup.add(line);

      const d3d = a.distanceTo(b);
      const dHoriz = Math.hypot(b.x - a.x, b.z - a.z);
      const dElev = b.y - a.y;
      const fmt = (m) => (m >= 1000 ? `${(m / 1000).toFixed(3)} km (${Math.round(m)} m)` : `${m.toFixed(1)} m`);
      if (rulerTextEl) {
        rulerTextEl.textContent =
          `实测 1:1 距离：水平 ${fmt(dHoriz)} ｜ 空间直线 ${fmt(d3d)} ｜ 高差 ${dElev >= 0 ? "+" : ""}${dElev.toFixed(1)} m`;
      }
    }
  }

  // ---------- 8. Inspector Drawer Logic (ZERO 3D building selection beacon!) ----------
  const inspPanel = document.getElementById("inspector-panel");
  let selectedBuilding = null;

  function closeInspector() {
    if (inspPanel) inspPanel.classList.add("hidden");
    selectedBuilding = null;
  }

  function showBuildingRecord(rec) {
    if (!rec || !inspPanel) return;
    const gps = localToLatLon(rec.cx, rec.cz);
    selectedBuilding = {
      cx: rec.cx,
      cz: rec.cz,
      rad: rec.rad,
      baseY: rec.baseY,
      topY: rec.topY,
      heightM: rec.heightM,
      name: rec.name || `NYC Building #${rec.bin}`,
    };

    document.getElementById("insp-district").textContent = rec.district || "Manhattan";
    document.getElementById("insp-title").textContent = rec.name || (rec.addr ? rec.addr : `曼哈顿建筑 #${rec.bin}`);
    document.getElementById("insp-subtitle").textContent =
      rec.nameZh || (rec.year > 0 ? `${rec.year} 年建成实测建筑` : "纽约市官方测绘建筑");
    document.getElementById("insp-height").textContent = `${rec.heightM.toFixed(1)} m`;
    document.getElementById("insp-height-ft").textContent = `${Math.round(rec.heightM / 0.3048).toLocaleString()} ft`;
    document.getElementById("insp-floors").textContent = `${rec.floors} F`;
    document.getElementById("insp-year").textContent = rec.year > 0 ? `建于 ${rec.year}` : "年代未录";
    document.getElementById("insp-elev").textContent = `${rec.elevM.toFixed(1)} m`;
    document.getElementById("insp-style").textContent = (STYLE_LABELS[rec.style] || STYLE_LABELS[0]).split(" ")[0];
    document.getElementById("insp-bin").textContent = rec.bin > 0 ? String(rec.bin) : "NYC Landmark";
    document.getElementById("insp-addr").textContent = rec.addr || "Manhattan, NY";
    document.getElementById("insp-coords").textContent = `${gps.lat.toFixed(5)}°N, ${Math.abs(gps.lon).toFixed(5)}°W`;

    if (studioDrawer) studioDrawer.close();
    inspPanel.classList.remove("hidden");
  }

  function showBuildingInspector(indexSlot) {
    const cx = bldgIndex[indexSlot * 6];
    const cz = bldgIndex[indexSlot * 6 + 1];
    const rad = bldgIndex[indexSlot * 6 + 2];
    const baseY = bldgIndex[indexSlot * 6 + 3];
    const topY = bldgIndex[indexSlot * 6 + 4];
    const metaIdx = Math.round(bldgIndex[indexSlot * 6 + 5]);
    if (!bldgMeta) {
      ensureBuildingMetaLoaded().then((loaded) => {
        if (loaded && loaded[metaIdx]) showBuildingInspector(indexSlot);
      });
      return;
    }
    const m = bldgMeta[metaIdx];
    if (!m) return;

    const [bin, name, nameZh, addr, heightM, elevM, year, style, floors, district] = m;
    if (heroByBin.has(bin)) {
      showBuildingRecord(heroByBin.get(bin));
      return;
    }

    showBuildingRecord({
      bin,
      name,
      nameZh,
      addr,
      heightM,
      elevM,
      year,
      style,
      floors,
      district,
      cx,
      cz,
      rad,
      baseY,
      topY,
    });
  }

  const btnCloseInsp = document.getElementById("btn-close-inspector");
  if (btnCloseInsp) btnCloseInsp.onclick = closeInspector;
  const btnInspFly = document.getElementById("btn-insp-fly");
  if (btnInspFly) {
    btnInspFly.onclick = () => {
      if (!selectedBuilding) return;
      if (isOnFoot()) exitCharacterMode("orbit");
      if (isDriving()) exitDrivingMode("orbit");
      const dist = Math.max(180, selectedBuilding.heightM * 1.45);
      camCtrl.flyTo(
        [selectedBuilding.cx, selectedBuilding.baseY + selectedBuilding.heightM * 0.45, selectedBuilding.cz],
        [dist * 0.65, dist * 0.52, dist * 0.72]
      );
    };
  }
  const btnInspStreet = document.getElementById("btn-insp-street");
  if (btnInspStreet) {
    btnInspStreet.onclick = () => {
      if (!selectedBuilding) return;
      if (isOnFoot()) exitCharacterMode("orbit");
      if (isDriving()) exitDrivingMode("orbit");
      camCtrl.jumpToStreetView(selectedBuilding.cx, selectedBuilding.cz, selectedBuilding.heightM);
      syncAllUiMode("street");
    };
  }

  // ---------- 9. Pointer Click Raycasting (Building Inspector & 1:1 Ruler) ----------
  document.querySelectorAll(".glass-panel, .modal-backdrop").forEach((el) => {
    ["pointerdown", "pointerup", "click"].forEach((ev) => {
      el.addEventListener(ev, (e) => e.stopPropagation());
    });
  });

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = { x: 0, y: 0 };
  let pointerStartedOnCanvas = false;
  const _fireOpts = { muzzlePos: null, isAiming: false, elapsed: 0 };

  function fireCurrentWeapon(isHolding = false) {
    if (!isOnFoot() || !gtaWeapons || (gtaSmartphone && gtaSmartphone.isOpen())) return null;
    drivingAudio.initOnGesture();
    const st = playerCharacter.getState();
    _fireOpts.muzzlePos = st.muzzlePos;
    _fireOpts.isAiming = st.isAiming;
    _fireOpts.elapsed = simElapsed;
    return gtaWeapons.firePrimary(st.aimOrigin, st.aimDir, isHolding, _fireOpts);
  }

  canvas.addEventListener("pointerdown", (e) => {
    restoreWindowFocusIfNeeded();
    if (
      isDriving() ||
      isOnFoot() ||
      (radialWheel && radialWheel.isOpen()) ||
      (worldMapModal && worldMapModal.isOpen()) ||
      (gtaSmartphone && gtaSmartphone.isOpen())
    ) {
      pointerStartedOnCanvas = false;
      return;
    }
    pointerStartedOnCanvas = e.target === canvas;
    downPos = { x: e.clientX, y: e.clientY };
    if (camCtrl.getMode() === "tactical" && e.button === 0 && e.target === canvas && !tacticalOrderMode && !demolitionMode) {
      boxSelectStart = { x: e.clientX, y: e.clientY };
      boxSelectDragging = false;
    } else {
      boxSelectStart = null;
      boxSelectDragging = false;
    }
  });

  // Per W3C Pointer Events spec, holding RMB (button=2) suppresses chorded LMB `pointerdown`!
  // Handle on-foot primary fire via `mousedown`/`mouseup` (e.button === 0) + `pointermove` buttons guard
  // so right-click ADS NEVER blocks left-click fire, while keeping aerial/demolition clicks double-fire-free.
  canvas.addEventListener("mousedown", (e) => {
    if (
      (radialWheel && radialWheel.isOpen()) ||
      (worldMapModal && worldMapModal.isOpen()) ||
      (gtaSmartphone && gtaSmartphone.isOpen())
    ) {
      return;
    }
    if (isDriving() && crisisVehicleMode) {
      if (e.target === canvas || document.pointerLockElement === canvas) {
        if (e.button === 0) fireCrisisTankWeapon(false);
        else if (e.button === 2) fireCrisisTankWeapon(true);
      }
      return;
    }
    if (!isOnFoot() || isDriving()) {
      return;
    }
    if ((e.target === canvas || document.pointerLockElement === canvas) && e.button === 0) {
      isPrimaryFireHeld = true;
      fireCurrentWeapon(false);
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 0) isPrimaryFireHeld = false;
  });
  window.addEventListener("pointerup", (e) => {
    if (e.button === 0) isPrimaryFireHeld = false;
  });
  window.addEventListener("pointermove", (e) => {
    if (isPrimaryFireHeld && (e.buttons & 1) === 0) {
      isPrimaryFireHeld = false;
    }
    if (boxSelectStart && (e.buttons & 1) !== 0 && camCtrl.getMode() === "tactical") {
      if (Math.hypot(e.clientX - boxSelectStart.x, e.clientY - boxSelectStart.y) > 8) {
        boxSelectDragging = true;
        if (tacticalHud) tacticalHud.setBoxSelect(boxSelectStart.x, boxSelectStart.y, e.clientX, e.clientY, true);
      }
    }
  });
  canvas.addEventListener("contextmenu", (e) => {
    if (isOnFoot() || (isDriving() && crisisVehicleMode)) e.preventDefault();
  });
  function restoreWindowFocusIfNeeded() {
    if (blurEcoTimer) {
      clearTimeout(blurEcoTimer);
      blurEcoTimer = 0;
    }
    if (isTabHidden) return;
    if (!isWindowFocused || framePacer.isEcoMode?.() || postProcess.isEcoMode?.()) {
      isWindowFocused = true;
      if (typeof framePacer.setEcoIdleFps === "function") framePacer.setEcoIdleFps(0);
      if (typeof postProcess.setEcoMode === "function") postProcess.setEcoMode(false);
    }
  }

  window.addEventListener("blur", () => {
    isPrimaryFireHeld = false;
    if (isTabHidden || blurEcoTimer) return;
    // Debounce unfocused throttle by 3s so transient focus flickers never stall gameplay at 15 FPS.
    blurEcoTimer = setTimeout(() => {
      blurEcoTimer = 0;
      if (isTabHidden) return;
      isWindowFocused = false;
      if (typeof framePacer.setEcoIdleFps === "function") framePacer.setEcoIdleFps(24);
      if (typeof postProcess.setEcoMode === "function") postProcess.setEcoMode(true);
    }, 3000);
  });
  window.addEventListener("focus", restoreWindowFocusIfNeeded);
  window.addEventListener("pointerdown", restoreWindowFocusIfNeeded, { passive: true });
  window.addEventListener("pointermove", restoreWindowFocusIfNeeded, { passive: true });
  window.addEventListener("keydown", restoreWindowFocusIfNeeded, { passive: true });
  window.addEventListener("wheel", restoreWindowFocusIfNeeded, { passive: true });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      isTabHidden = true;
      if (blurEcoTimer) {
        clearTimeout(blurEcoTimer);
        blurEcoTimer = 0;
      }
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      isPrimaryFireHeld = false;
      if (typeof drivingAudio.suspendForBackground === "function") {
        drivingAudio.suspendForBackground();
      }
      bgPausedCount++;
    } else {
      isTabHidden = false;
      restoreWindowFocusIfNeeded();
      if (typeof framePacer.resetPhase === "function") {
        framePacer.resetPhase(performance.now());
      }
      if (typeof drivingAudio.resumeFromBackground === "function") {
        drivingAudio.resumeFromBackground();
      }
      if (!rafId && animateFnRef) {
        rafId = requestAnimationFrame(animateFnRef);
      }
    }
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (!isOnFoot() || (gtaSmartphone && gtaSmartphone.isOpen())) return;
      if (Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      gtaWeapons.cycleWeapon(e.deltaY > 0 ? 1 : -1);
    },
    { passive: false }
  );

  function resolveHitBuildingBin(hitObj, hitPt) {
    let curr = hitObj;
    while (curr) {
      const hBin = curr.userData?.heroBin;
      if (Number.isFinite(hBin) && hBin > 0) return hBin;
      const hName = (curr.userData?.heroName || "").toLowerCase();
      if (hName && heroByKey.has(hName)) return heroByKey.get(hName).bin;
      const gName = (curr.name || "").toLowerCase();
      if (gName && heroByKey.has(gName)) return heroByKey.get(gName).bin;
      curr = curr.parent;
    }
    if (hitPt) {
      const bx = Math.floor(hitPt.x / 200);
      const bz = Math.floor(hitPt.z / 200);
      let bestBin = 0;
      let bestScore = Infinity;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = pickGrid.get(`${bx + dx},${bz + dz}`);
          if (!list) continue;
          for (const i of list) {
            const cx = bldgIndex[i * 6];
            const cz = bldgIndex[i * 6 + 1];
            const rad = bldgIndex[i * 6 + 2];
            const topY = bldgIndex[i * 6 + 4];
            const d = Math.hypot(hitPt.x - cx, hitPt.z - cz);
            if (d > rad + 18) continue;
            const yPenalty = hitPt.y > topY + 6 ? (hitPt.y - topY) * 0.25 : 0;
            const score = d / Math.max(rad, 10) + yPenalty;
            if (score < bestScore) {
              bestScore = score;
              const metaIdx = Math.round(bldgIndex[i * 6 + 5]);
              bestBin = (bldgBins ? bldgBins[metaIdx] : bldgMeta?.[metaIdx]?.[0]) || 0;
            }
          }
        }
      }
      if (bestBin > 0) return bestBin;
    }
    return 0;
  }

  function setDemolitionMode(enabled) {
    const next = Boolean(enabled);
    if (next === demolitionMode) return demolitionMode;
    demolitionMode = next;
    if (demolitionMode) {
      if (rulerActive) setRuler(false);
      closeInspector();
      if (radialWheel) radialWheel.close();
      if (worldMapModal) worldMapModal.close();
      if (studioDrawer) studioDrawer.close();
      drivingAudio.initOnGesture();
    }
    if (canvas) canvas.style.cursor = demolitionMode ? "crosshair" : "";
    document.body.classList.toggle("nyc-demolition-active", demolitionMode);
    if (minimalChrome && typeof minimalChrome.setDemolitionMode === "function") {
      minimalChrome.setDemolitionMode(demolitionMode);
    }
    return demolitionMode;
  }

  function normalizeApiWorldPos(pos) {
    if (!pos) return null;
    if (Array.isArray(pos) && pos.length >= 3) {
      return _apiWorldPos.set(Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0);
    }
    if (typeof pos === "object" && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
      const y = Number.isFinite(pos.y) ? pos.y : terrain.sample(pos.x, pos.z) + 12.0;
      return _apiWorldPos.set(pos.x, y, pos.z);
    }
    return null;
  }

  const ManhattanGameAPI = {
    damageAtPoint(worldPos, opts = {}) {
      const pt = normalizeApiWorldPos(worldPos);
      if (!pt || !buildingDestruction || typeof buildingDestruction.damageAtPoint !== "function") {
        return null;
      }
      const res = buildingDestruction.damageAtPoint(pt, opts);
      syncDamagedBuildingsUi();
      sky.invalidateShadows();
      forceShadowNow = true;
      return res;
    },
    collapseBuilding(bin, opts = {}) {
      if (!buildingDestruction || typeof buildingDestruction.collapseBuilding !== "function") {
        return null;
      }
      const res = buildingDestruction.collapseBuilding(bin, opts);
      syncDamagedBuildingsUi();
      sky.invalidateShadows();
      forceShadowNow = true;
      return res;
    },
    restoreBuilding(bin) {
      if (!buildingDestruction || typeof buildingDestruction.restoreBuilding !== "function") {
        return false;
      }
      const res = buildingDestruction.restoreBuilding(bin);
      syncDamagedBuildingsUi();
      sky.invalidateShadows();
      forceShadowNow = true;
      return res;
    },
    restoreAll() {
      if (!buildingDestruction || typeof buildingDestruction.restoreAll !== "function") {
        return 0;
      }
      const res = buildingDestruction.restoreAll();
      if (streetSystem && typeof streetSystem.restoreAllHiddenProps === "function") {
        streetSystem.restoreAllHiddenProps();
      }
      if (streetSystem && typeof streetSystem.restoreHijackedParkedCars === "function") {
        streetSystem.restoreHijackedParkedCars();
      }
      hijackedParkedSpots.length = 0;
      syncDamagedBuildingsUi();
      sky.invalidateShadows();
      forceShadowNow = true;
      return res;
    },
    getBuildingState(bin) {
      return buildingDestruction && typeof buildingDestruction.getBuildingState === "function"
        ? buildingDestruction.getBuildingState(bin)
        : null;
    },
    getDestroyedBuildings() {
      return buildingDestruction && typeof buildingDestruction.getDestroyedBuildings === "function"
        ? buildingDestruction.getDestroyedBuildings()
        : [];
    },
    setDemolitionMode(enabled) {
      return setDemolitionMode(enabled);
    },
    isDemolitionMode() {
      return demolitionMode;
    },
    onBuildingEvent(cb) {
      return buildingDestruction && typeof buildingDestruction.onBuildingEvent === "function"
        ? buildingDestruction.onBuildingEvent(cb)
        : () => {};
    },
    getStats() {
      return buildingDestruction && typeof buildingDestruction.getStats === "function"
        ? buildingDestruction.getStats()
        : null;
    },
    // ---------- Phase-12 GTA-5 Character, Weapons, Carjacking, Smartphone & Gameplay APIs ----------
    enterCharacterMode(pos = null) {
      return enterCharacterMode(pos);
    },
    exitCharacterMode(nextMode = "orbit") {
      return exitCharacterMode(nextMode);
    },
    selectWeapon(id) {
      if (!gtaWeapons) return null;
      const ws = gtaWeapons.selectWeapon(id);
      const resolvedId = typeof ws === "string" ? ws : ws && ws.id;
      if (playerCharacter && resolvedId) playerCharacter.setWeapon(resolvedId);
      return ws;
    },
    fireWeapon(opts = null) {
      if (!gtaWeapons) return null;
      drivingAudio.initOnGesture();
      if (opts && opts.origin && opts.dir) {
        return gtaWeapons.firePrimary(opts.origin, opts.dir, Boolean(opts.isHolding), opts);
      }
      if (isOnFoot()) {
        return fireCurrentWeapon(Boolean(opts && opts.isHolding));
      }
      camera.getWorldDirection(_skyLookDir);
      return gtaWeapons.firePrimary(camera.position, _skyLookDir, Boolean(opts && opts.isHolding), opts || {});
    },
    detonateC4() {
      if (!gtaWeapons) return { detonated: 0 };
      lastC4DetonateTime = simElapsed;
      const res = gtaWeapons.detonateC4();
      syncDamagedBuildingsUi();
      sky.invalidateShadows();
      forceShadowNow = true;
      return res;
    },
    hijackNearestCar() {
      return hijackNearestCar();
    },
    toggleSmartphone(open) {
      if (!gtaSmartphone) return false;
      if (typeof open === "boolean") {
        if (open) gtaSmartphone.open();
        else gtaSmartphone.close();
        return gtaSmartphone.isOpen();
      }
      return gtaSmartphone.toggle();
    },
    toggleShop() {
      return gtaSmartphone && typeof gtaSmartphone.toggleShop === "function"
        ? gtaSmartphone.toggleShop()
        : false;
    },
    quickRefillAmmo() {
      drivingAudio.initOnGesture();
      return gtaGameplay && typeof gtaGameplay.quickRefillAmmo === "function"
        ? gtaGameplay.quickRefillAmmo()
        : { ok: false };
    },
    buyUpgrade(id) {
      return gtaGameplay && typeof gtaGameplay.buyUpgrade === "function"
        ? gtaGameplay.buyUpgrade(id)
        : { ok: false };
    },
    openSupplyCrate(crateId) {
      return gtaGameplay && typeof gtaGameplay.openSupplyCrate === "function"
        ? gtaGameplay.openSupplyCrate(crateId)
        : { ok: false };
    },
    openCrate(crateId) {
      return gtaGameplay && typeof gtaGameplay.openSupplyCrate === "function"
        ? gtaGameplay.openSupplyCrate(crateId)
        : { ok: false };
    },
    getCrateModalState() {
      return gtaHud && typeof gtaHud.getCrateModalState === "function"
        ? gtaHud.getCrateModalState()
        : { open: false, phase: "closed" };
    },
    skipCrateSpin() {
      return gtaHud && typeof gtaHud.skipCrateAnimation === "function"
        ? gtaHud.skipCrateAnimation()
        : false;
    },
    closeCrateModal() {
      return gtaHud && typeof gtaHud.closeCrateModal === "function"
        ? gtaHud.closeCrateModal()
        : false;
    },
    getShopState() {
      return gtaGameplay && typeof gtaGameplay.getShopState === "function"
        ? gtaGameplay.getShopState()
        : null;
    },
    startMission(id) {
      return gtaGameplay ? gtaGameplay.startMission(id) : { ok: false };
    },
    buyProperty(id) {
      return gtaGameplay ? gtaGameplay.buyProperty(id) : { ok: false };
    },
    setWantedLevel(stars) {
      if (!gtaGameplay) return 0;
      const pos = isOnFoot()
        ? playerCharacter.getState()
        : isDriving()
          ? playerVehicle.getTelemetry()
          : camCtrl.orbit.target;
      const lvl = gtaGameplay.setWantedLevel(stars, { x: pos.x, z: pos.z }, "api");
      const numStars =
        typeof lvl === "number"
          ? lvl
          : lvl && Number.isFinite(lvl.wantedStars)
            ? lvl.wantedStars
            : Number(stars) || 0;
      if (natureSystem && typeof natureSystem.setWantedLevel === "function") {
        const onFootNow = isOnFoot();
        const vx = onFootNow
          ? pos.vx || 0
          : isDriving()
            ? Math.sin(pos.headingRad || 0) * (pos.speedMs || 0)
            : 0;
        const vz = onFootNow
          ? pos.vz || 0
          : isDriving()
            ? Math.cos(pos.headingRad || 0) * (pos.speedMs || 0)
            : 0;
        natureSystem.setWantedLevel(
          numStars,
          { x: pos.x, y: pos.y || 0, z: pos.z, isOnFoot: onFootNow },
          { x: vx, z: vz, isOnFoot: onFootNow },
          onFootNow
        );
      }
      return lvl;
    },
    getGameState() {
      const gp = gtaGameplay ? gtaGameplay.getState() : null;
      const cs = playerCharacter ? playerCharacter.getState() : null;
      const ws = gtaWeapons ? gtaWeapons.getWeaponState() : null;
      const parked = playerVehicle && typeof playerVehicle.getParkedState === "function" ? playerVehicle.getParkedState() : null;
      return {
        mode: isDriving() ? "drive" : isOnFoot() ? "character" : camCtrl.getMode(),
        isDriving: isDriving(),
        isOnFoot: isOnFoot(),
        smartphoneOpen: Boolean(gtaSmartphone && gtaSmartphone.isOpen()),
        demolitionMode,
        parkedPlayerCar: parked,
        character: cs ? { active: cs.active, x: cs.x, y: cs.y, z: cs.z, yaw: cs.yaw, hp: cs.hp, armor: cs.armor, weaponId: cs.weaponId, isAiming: cs.isAiming, isSprinting: cs.isSprinting } : null,
        weapon: ws ? { ...ws } : null,
        gameplay: gp,
        pursuitBlips: natureSystem && typeof natureSystem.getPursuitBlips === "function" ? natureSystem.getPursuitBlips() : [],
      };
    },
    getSystems() {
      return {
        playerCharacter,
        gtaWeapons,
        gtaGameplay,
        gtaSmartphone,
        gtaHud,
        playerVehicle,
        buildingDestruction,
        worldPhysics,
        get pedSystem() {
          return pedSystem;
        },
        get natureSystem() {
          return natureSystem;
        },
        get streetSystem() {
          return streetSystem;
        },
        get rooftopSystem() {
          return rooftopSystem;
        },
        heroSystem,
        bridgeSystem,
        elevatedHighways,
        tunnelsSystem,
        gtaRadar,
        minimalChrome,
        drivingHud,
        drivingAudio,
        sky,
        postProcess,
        framePacer,
      };
    },
  };
  window.ManhattanGameAPI = ManhattanGameAPI;
  window.__NYC_QA__ = ManhattanGameAPI;

  const _elevHitsScratch = [];
  const _elevSafeMeshesScratch = [];

  function raycastTerrainGround(ray, maxDist = 4500) {
    const ox = ray.origin.x;
    const oy = ray.origin.y;
    const oz = ray.origin.z;
    const dx = ray.direction.x;
    const dy = ray.direction.y;
    const dz = ray.direction.z;
    const effMaxDist =
      dy < -0.05 ? Math.min(maxDist, Math.max(200, ((oy + 10) / -dy) * 1.25)) : maxDist;
    if (oy <= terrain.sample(ox, oz) + 0.44) {
      return {
        point: new THREE.Vector3(ox, terrain.sample(ox, oz) + 0.44, oz),
        dist: 0,
      };
    }
    const steps = 24;
    const dt = effMaxDist / steps;
    let prevT = 0;
    for (let i = 1; i <= steps; i++) {
      const t = i * dt;
      const px = ox + dx * t;
      const py = oy + dy * t;
      const pz = oz + dz * t;
      if (py <= terrain.sample(px, pz) + 0.44) {
        let lo = prevT;
        let hi = t;
        for (let b = 0; b < 4; b++) {
          const mid = 0.5 * (lo + hi);
          const mx = ox + dx * mid;
          const my = oy + dy * mid;
          const mz = oz + dz * mid;
          if (my <= terrain.sample(mx, mz) + 0.44) hi = mid;
          else lo = mid;
        }
        const hitT = 0.5 * (lo + hi);
        const hx = ox + dx * hitT;
        const hz = oz + dz * hitT;
        const hy = terrain.sample(hx, hz) + 0.44;
        return {
          point: new THREE.Vector3(hx, hy, hz),
          dist: hitT,
        };
      }
      prevT = t;
    }
    return null;
  }

  function collectSafeElevatedMeshes(node, out) {
    if (!node || !node.visible) return;
    if (
      node.isMesh &&
      node.geometry &&
      node.geometry.getAttribute("position")?.array != null
    ) {
      out.push(node);
    }
    const ch = node.children;
    for (let i = 0; i < ch.length; i++) {
      collectSafeElevatedMeshes(ch[i], out);
    }
  }

  function raycastElevatedSafe(rc) {
    if (!elevatedHighways || !elevatedHighways.group) return null;
    _elevSafeMeshesScratch.length = 0;
    collectSafeElevatedMeshes(elevatedHighways.group, _elevSafeMeshesScratch);
    if (_elevSafeMeshesScratch.length === 0) return null;
    _elevHitsScratch.length = 0;
    rc.intersectObjects(_elevSafeMeshesScratch, false, _elevHitsScratch);
    return _elevHitsScratch.length > 0 ? _elevHitsScratch[0] : null;
  }

  function findNearestBuildingSlot(hitPt) {
    const bx = Math.floor(hitPt.x / 200);
    const bz = Math.floor(hitPt.z / 200);
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = pickGrid.get(`${bx + dx},${bz + dz}`);
        if (!list) continue;
        for (const i of list) {
          const cx = bldgIndex[i * 6];
          const cz = bldgIndex[i * 6 + 1];
          const rad = bldgIndex[i * 6 + 2];
          const topY = bldgIndex[i * 6 + 4];
          const d = Math.hypot(hitPt.x - cx, hitPt.z - cz);
          if (d > rad + 18) continue;
          const yPenalty = hitPt.y > topY + 6 ? (hitPt.y - topY) * 0.25 : 0;
          const score = d / Math.max(rad, 10) + yPenalty;
          if (score < bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }
      }
    }
    return bestIdx;
  }

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    console.warn("[WebGL] context lost");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    console.info("[WebGL] context restored");
    sky.invalidateShadows();
    forceShadowNow = true;
  });

  canvas.addEventListener("pointerup", (e) => {
    if (
      isDriving() ||
      isOnFoot() ||
      (radialWheel && radialWheel.isOpen()) ||
      (worldMapModal && worldMapModal.isOpen()) ||
      (gtaSmartphone && gtaSmartphone.isOpen()) ||
      !pointerStartedOnCanvas ||
      e.target !== canvas ||
      e.button !== 0
    ) {
      return;
    }
    pointerStartedOnCanvas = false;

    // Tactical Mode Left-Drag Box Selection & Left-Click Squad Selection (NEVER pop building real-estate card!)
    if (camCtrl.getMode() === "tactical" && !tacticalOrderMode && !demolitionMode && tacticalUnits) {
      const wasDragging = boxSelectDragging;
      const bStart = boxSelectStart;
      boxSelectStart = null;
      boxSelectDragging = false;
      if (tacticalHud) tacticalHud.setBoxSelect(0, 0, 0, 0, false);
      if (wasDragging && bStart) {
        tacticalUnits.selectSquadsInScreenRect(bStart.x, bStart.y, e.clientX, e.clientY, camera, e.shiftKey);
        return;
      }
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) <= 8) {
        const rectT = canvas.getBoundingClientRect();
        const ndcX = ((e.clientX - rectT.left) / rectT.width) * 2 - 1;
        const ndcY = -((e.clientY - rectT.top) / rectT.height) * 2 + 1;
        tacticalUnits.pickSquadAtScreen(ndcX, ndcY, camera, e.shiftKey);
      }
      return;
    }

    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;

    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    // Tactical Support Left-Click Targeting (`Z` M1 120mm Artillery / `B` Barricade / `C` Clear!)
    if (camCtrl.getMode() === "tactical" && tacticalOrderMode && tacticalUnits) {
      try {
        drivingAudio.initOnGesture();
        const sHit = raycastStaticBuildingsFiltered(raycaster.ray.origin, raycaster.ray.direction, 3200);
        const gHit = raycastTerrainGround(raycaster.ray, 3200);
        if (tacticalOrderMode === "artillery") {
          const hitBldg = Boolean(sHit && sHit.hit && (!gHit || sHit.dist <= gHit.dist));
          const pt = hitBldg ? sHit.point : (gHit ? gHit.point : null);
          if (pt) {
            tacticalUnits.fireTankArtillery(pt.x, pt.y, pt.z, hitBldg);
            sky.invalidateShadows();
          }
        } else if ((tacticalOrderMode === "barricade" || tacticalOrderMode === "mine") && gHit?.point) {
          tacticalUnits.dispatchMobileBuild(
            tacticalOrderMode,
            gHit.point.x,
            gHit.point.z,
            camCtrl.getTacticalFocus().yaw + Math.PI * 0.5
          );
          sky.invalidateShadows();
        } else if (tacticalOrderMode === "clear" && gHit?.point) {
          tacticalUnits.clearObstacleAt(gHit.point.x, gHit.point.z);
          sky.invalidateShadows();
        } else if (tacticalOrderMode.startsWith("airdrop_") && gHit?.point) {
          requestAirdrop(tacticalOrderMode, gHit.point.x, gHit.point.z);
        }
        setTacticalOrder("");
      } catch (err) {
        console.error("[TacticalOrder]", err);
      }
      return;
    }

    // Interactive Demolition Mode (`B` key): fast <0.05ms sectional `currentTopY`-aware building + hero raycast!
    if (demolitionMode) {
      try {
        drivingAudio.initOnGesture();
        const sHit = raycastStaticBuildingsFiltered(raycaster.ray.origin, raycaster.ray.direction, 4000);
        if (!sHit || !sHit.hit) return;
        const hitPt = { x: sHit.point.x, y: sHit.point.y, z: sHit.point.z };
        const hitBin = sHit.bin > 0 ? sHit.bin : resolveHitBuildingBin(null, sHit.point);
        if (e.shiftKey) {
          let res = hitBin > 0
            ? ManhattanGameAPI.collapseBuilding(hitBin, { impactPoint: hitPt, force: 120, type: "explosion" })
            : null;
          if (!res || !res.hit) {
            ManhattanGameAPI.damageAtPoint(hitPt, { radius: 12.0, force: 140, type: "explosion", bin: hitBin || undefined });
          }
        } else {
          ManhattanGameAPI.damageAtPoint(hitPt, { radius: 8.5, force: 68, type: "explosion", bin: hitBin || undefined });
        }
      } catch (err) {
        console.error("[Demolition]", err);
      }
      return;
    }

    // Fast <0.05ms building + Hero Landmark raycast (NEVER passes CPU-released static ground meshes to Raycaster!)
    const sHit = raycastStaticBuildingsFiltered(raycaster.ray.origin, raycaster.ray.direction, 4000);
    if (rulerActive) {
      const groundHit = raycastTerrainGround(raycaster.ray, 4500);
      const elevHit = raycastElevatedSafe(raycaster);
      let bestPt = groundHit ? groundHit.point : null;
      let bestDist = groundHit ? groundHit.dist : Infinity;
      if (elevHit && elevHit.distance < bestDist) {
        bestPt = elevHit.point;
        bestDist = elevHit.distance;
      }
      if (sHit && sHit.hit && sHit.dist < bestDist) {
        bestPt = sHit.point;
      }
      if (bestPt) addRulerPoint(bestPt);
      return;
    }

    if (sHit && sHit.hit) {
      if (sHit.bin > 0 && heroByBin.has(sHit.bin)) {
        showBuildingRecord(heroByBin.get(sHit.bin));
        return;
      }
      if (sHit.bin > 0 && binToIndexSlot.has(sHit.bin)) {
        showBuildingInspector(binToIndexSlot.get(sHit.bin));
        return;
      }
      const fallbackIdx = findNearestBuildingSlot(sHit.point);
      if (fallbackIdx >= 0) {
        showBuildingInspector(fallbackIdx);
      }
      return;
    }

    // Open-ground click: analytic ray-vs-terrain march + height-aware pickGrid fallback
    const groundHit = raycastTerrainGround(raycaster.ray, 4500);
    if (!groundHit) return;
    const bestIdx = findNearestBuildingSlot(groundHit.point);
    if (bestIdx >= 0) {
      showBuildingInspector(bestIdx);
    }
  });

  // ---------- 10. Lighting, Atmosphere (AgX 16:45 Golden Default), Shadow/Street Culling & Driving Mode ----------
  let currentHour = 16.75; // 16:45 Golden Afternoon default (#301)
  let currentWeather = "golden";
  let hourGlide = null;

  postProcess.setQuality(currentQuality);

  const skyOpts = {
    weather: currentWeather,
    quality: currentQuality,
    cameraAltitude: camera.position.y,
    elapsed: 0,
    isDriving: false,
    isOnFoot: false,
    isTactical: false,
    lookDir: _skyLookDir,
  };
  const waterMaterials = [riverWaterMat, lakeWaterMat];

  function applySkyState(elapsed = simElapsed) {
    const _camModeNow = camCtrl.getMode();
    skyOpts.weather = currentWeather;
    skyOpts.quality = currentQuality;
    skyOpts.cameraAltitude = camera.position.y;
    skyOpts.elapsed = elapsed;
    skyOpts.isDriving = isDriving();
    skyOpts.isOnFoot = isOnFoot();
    skyOpts.isTactical = _camModeNow === "tactical" && !camCtrl.isTacticalAtlas();
    camera.getWorldDirection(_skyLookDir);
    skyOpts.lookDir = _skyLookDir;
    const envState = sky.updateTime(
      currentHour,
      camCtrl.orbit.target,
      waterMaterials,
      buildingMat,
      surfaceMaterials,
      skyOpts
    );

    if (envState && Number.isFinite(envState.exposure)) {
      renderer.toneMappingExposure = envState.exposure;
    }

    const nf =
      envState && typeof envState.nightFactor === "number"
        ? envState.nightFactor
        : sky.getNightFactor();

    outerBoroughs.update(nf);

    // Sync rain ripples onto street/surface materials & keep water sky-band uniforms locked
    const rainVal =
      currentWeather === "neon_rain" || currentWeather === "rain"
        ? 0.96
        : currentWeather === "after_rain"
          ? 0.35
          : 0.0;
    for (let i = 0, len = surfaceMaterials.length; i < len; i++) {
      const u = surfaceMaterials[i]?.userData?.uniforms;
      if (u && u.uRain) u.uRain.value = rainVal;
    }
    if (envState) {
      for (let i = 0; i < waterMaterials.length; i++) {
        const wu = waterMaterials[i]?.uniforms;
        if (!wu) continue;
        if (wu.uSkyMid && envState.skyMid) wu.uSkyMid.value.copy(envState.skyMid);
        if (wu.uSkyHorizonAnti && envState.skyHorizonAnti) wu.uSkyHorizonAnti.value.copy(envState.skyHorizonAnti);
        if (wu.uWarmHorizon && Number.isFinite(envState.warmHorizon)) wu.uWarmHorizon.value = envState.warmHorizon;
      }
    }
    return envState;
  }

  // Altitude-Adaptive Dynamic camera.near / camera.far for Razor-Sharp 24-Bit Perspective Depth
  // (keeps skyMesh R=28km & cloudDome R=32km 100% inside far >= 36km while giving 6.0mm aerial precision!)
  function updateAdaptiveCameraClip(camAGL) {
    let targetNear;
    let targetFar;
    if (isDriving()) {
      const cm = playerVehicle.getCameraMode();
      if (cm === "hood" || cm === "cockpit") {
        targetNear = 0.35;
        targetFar = 36000;
      } else {
        targetNear = 0.75;
        targetFar = 36000;
      }
    } else if (isOnFoot()) {
      targetNear = 0.35;
      targetFar = 36000;
    } else if (camAGL < 25.0) {
      targetNear = 0.75;
      targetFar = 36000;
    } else {
      targetNear = THREE.MathUtils.clamp(camAGL * 0.035, 0.85, 28.0);
      targetFar = THREE.MathUtils.clamp(36000 + camAGL * 4.0, 36000, 42000);
    }
    if (Math.abs(targetNear - camera.near) > 0.02 || Math.abs(targetFar - camera.far) > 50.0) {
      camera.near = targetNear;
      camera.far = targetFar;
      camera.updateProjectionMatrix();
    }
  }

  // Zero-allocation Dynamic Shadow-Caster Frustum Culling + Altitude-Adaptive Street & Aerial Zone Culling!
  // - Keeps ALL 32 building chunks & ALL ParkTrees 100% visible in aerials (hEff >= 100-110m).
  // - Above 220m AGL (aerial V1/V2/V3): hides sub-pixel streetSystem entirely & disables its shadows (+20 FPS!).
  // - Above 95m AGL: disables streetSystem shadow casting via zero-alloc lossless `setShadowsEnabled(false)`.
  // - Between 45m and 220m AGL (e.g. V4 118m Rotunda): culls far non-selfCulled streetSystem zones beyond 1,150m XZ.
  // - Below 45m AGL (AGENTS.md street-level culling): culls off-horizon ParkTrees_* & non-selfCulled street zones
  //   (> 1,350m), hides rooftops < 22m AGL, and disables distant canopy (> 320m) / rooftop / pedestrian shadows!
  let lastRooftopShadowCast = true;
  let lastStreetShadowsOn = true;
  let streetPsoWarmFrames = 0;
  let naturePsoWarmFrames = 0;

  function applyStreetLevelZoneCulling(camX, camZ, camAGL, hEff, sb) {
    const effShadowHalf = sb ? (camAGL < 45.0 ? Math.min(sb.halfExtent, 145.0) : sb.halfExtent) : Infinity;
    const minSX = sb ? sb.cx - effShadowHalf : -Infinity;
    const maxSX = sb ? sb.cx + effShadowHalf : Infinity;
    const minSZ = sb ? sb.cz - effShadowHalf : -Infinity;
    const maxSZ = sb ? sb.cz + effShadowHalf : Infinity;

    const warmingStreet = streetPsoWarmFrames > 0;
    const isTacModeNow = camCtrl.getMode() === "tactical";
    const isTacAtlasNow = isTacModeNow && camCtrl.isTacticalAtlas();
    const isTacStreetHidden = isTacModeNow && camAGL > 55.0;
    const showStreetGroup = detailsOn && !isTacStreetHidden && (camAGL <= 220.0 || warmingStreet);
    const wantStreetShadows = showStreetGroup && (camAGL <= 95.0 || warmingStreet);
    if (streetSystem && streetSystem.group) {
      if (streetSystem.group.visible !== showStreetGroup) {
        streetSystem.group.visible = showStreetGroup;
      }
      if (typeof streetSystem.setShadowsEnabled === "function" && wantStreetShadows !== lastStreetShadowsOn) {
        lastStreetShadowsOn = wantStreetShadows;
        streetSystem.setShadowsEnabled(wantStreetShadows);
      }
    }

    const cullNatureByDist = hEff < 100.0;
    const isStreetBand = hEff < 45.0;
    const isStreetAgl = camAGL <= 45.0;
    const isMidAltStreetBand = camAGL > 45.0 && camAGL <= 220.0;
    const midStreetBlend = isMidAltStreetBand ? Math.min(1.0, (camAGL - 45.0) / 75.0) : 0.0;
    let maxNatureDist = Infinity;
    let maxNatureDistSq = Infinity;
    if (cullNatureByDist) {
      const zt = hEff <= 45.0 ? 0.0 : (hEff - 45.0) / 55.0;
      maxNatureDist = 1350.0 + zt * 4150.0; // 1,350m @ <= 45m -> 5,500m @ 100m
      maxNatureDistSq = maxNatureDist * maxNatureDist;
    }
    const streetCanopyShadowDistSq = 320.0 * 320.0;

    for (let i = 0, len = streetZoneCullEntries.length; i < len; i++) {
      const e = streetZoneCullEntries[i];
      if (e.isStreetFurniture && !showStreetGroup) continue;
      const m = e.mesh;
      const dx = camX < e.minX ? e.minX - camX : camX > e.maxX ? camX - e.maxX : 0.0;
      const dz = camZ < e.minZ ? e.minZ - camZ : camZ > e.maxZ ? camZ - e.maxZ : 0.0;
      const dSq = dx * dx + dz * dz;

      if (!e.selfCulled) {
        let shouldCull = false;
        if (e.isStreetFurniture) {
          if (isStreetAgl) {
            const effDist = Number.isFinite(e.cullDist) ? Math.min(maxNatureDist, e.cullDist) : maxNatureDist;
            shouldCull = dSq > effDist * effDist;
          } else if (isMidAltStreetBand) {
            const baseDist = Number.isFinite(e.cullDist) ? e.cullDist : 1150.0;
            const effDist = baseDist + (Math.max(baseDist, 1150.0) - baseDist) * midStreetBlend;
            shouldCull = dSq > effDist * effDist;
          }
        } else {
          shouldCull = cullNatureByDist && dSq > maxNatureDistSq;
        }
        if (shouldCull) {
          if (m.visible) {
            m.visible = false;
            e.culledByZone = true;
          }
        } else if (e.culledByZone) {
          // Never re-enable a micro-prop beyond its tiered userData.cullDist!
          if (!e.isStreetFurniture || !isStreetAgl || dSq <= e.cullDistSq) {
            m.visible = true;
            e.culledByZone = false;
          }
        }
      }

      if (e.origCastShadow) {
        let shouldCast = m.visible;
        if (shouldCast && e.isStreetFurniture && !wantStreetShadows) {
          shouldCast = false;
        }
        if (shouldCast && sb) {
          shouldCast = e.maxX >= minSX && e.minX <= maxSX && e.maxZ >= minSZ && e.minZ <= maxSZ;
        }
        if (shouldCast && isStreetBand && e.isTreeCanopy && dSq > streetCanopyShadowDistSq) {
          shouldCast = false;
        }
        if (m.castShadow !== shouldCast) m.castShadow = shouldCast;
      }
    }

    // Apply authoritative tiered street-furniture distance culling (340m / 480m / 780m) right after zone culling
    if (streetSystem && streetSystem.group.visible && typeof streetSystem.applyTieredCulling === "function") {
      streetSystem.applyTieredCulling(camX, camZ, camAGL);
    }

    // Hide rooftopSystem in tactical close-up (saves 1.2M tris!), below 22m AGL, and above 360m AGL
    if (rooftopSystem) {
      const showRoof = detailsOn && !(isTacModeNow && !isTacAtlasNow) && hEff >= 22.0 && camAGL <= 360.0;
      if (rooftopSystem.group.visible !== showRoof) rooftopSystem.group.visible = showRoof;
      const roofCast = showRoof && !isStreetBand && !isTacModeNow;
      if (roofCast !== lastRooftopShadowCast) {
        lastRooftopShadowCast = roofCast;
        for (let i = 0; i < rooftopShadowMeshes.length; i++) {
          rooftopShadowMeshes[i].castShadow = roofCast;
        }
      }
    }
    // Note: pedSystem owns its real-time local streaming crowd shadows (<= 85m AGL ON, > 95m AGL OFF)
    // inside pedestrians.js — never override streamCluster.pedMesh.castShadow here!
  }

  function updateShadowCulling() {
    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;
    const camAGL = Math.max(0.0, camY - terrain.sample(camX, camZ));
    const hEff = camY < camAGL ? camY : camAGL;

    // Keep perspective near/far tightly matched to camera altitude & driving camera mode!
    updateAdaptiveCameraClip(camAGL);

    const isTacMode = camCtrl.getMode() === "tactical";
    const isTacAtlas = isTacMode && camCtrl.isTacticalAtlas();
    const tf = isTacMode ? camCtrl.getTacticalFocus() : null;
    const cullX = isTacMode ? tf.x : camX;
    const cullZ = isTacMode ? tf.z : camZ;

    // Zero-recompile tactical/aerial shader LOD: full street-eye PBR on dGPU, balanced 0.55 on Iris Xe iGPU
    const wantStreetDetail = isTacMode
      ? (!isTacAtlas && tf && tf.span < 45.0 ? (isIntegratedGpu ? 0.55 : 1.0) : 0.0)
      : camAGL <= 85.0
        ? (isIntegratedGpu ? 0.55 : 1.0)
        : 0.0;
    if (buildingMat?.userData?.uniforms?.uStreetDetailScale) {
      buildingMat.userData.uniforms.uStreetDetailScale.value = wantStreetDetail;
    }
    if (roadMat?.userData?.uniforms?.uStreetDetailScale) {
      roadMat.userData.uniforms.uStreetDetailScale.value = wantStreetDetail;
    }
    if (landMat?.userData?.uniforms?.uStreetDetailScale) {
      landMat.userData.uniforms.uStreetDetailScale.value = wantStreetDetail;
    }

    // Altitude-adaptive aerial LOD: hide sub-pixel street details >115m AGL & guardrails in Commander view!
    // 100% restored automatically below 115m AGL for street, driving & on-foot play!
    const isTacClose = isTacMode && !isTacAtlas;
    const showRoadMarkings = !isTacAtlas && camAGL <= 115.0;
    const showElevGuardrails = !isTacMode ? camAGL <= 115.0 : (isTacClose && Boolean(tf && tf.span < 45.0));
    const showFineStreetDetails = camAGL <= 220.0;
    const showAerialSidewalks = camAGL <= 300.0;
    const useFullGround = !isTacMode && camAGL > 520.0;
    const groundDist = isTacMode
      ? isTacAtlas
        ? Math.max(620, tf.span * 1.85)
        : Math.max(120, tf.span * 1.45)
      : camAGL <= 45.0
        ? isIntegratedGpu
          ? 340.0
          : 520.0
        : Math.min(2400.0, 620.0 + camAGL * 4.5);

    // Guarantee ground layers turn back ON whenever updateShadowCulling runs above ground,
    // and keep surface world hidden while sealed inside the underground subway chamber!
    if (wasUndergroundSubway) {
      if (piersMesh) piersMesh.visible = false;
      if (plazasMesh) plazasMesh.visible = false;
      if (oceanPlane) oceanPlane.visible = false;
      if (lakesMesh) lakesMesh.visible = false;
      if (heroSystem?.group) heroSystem.group.visible = false;
      if (elevatedHighways?.group) elevatedHighways.group.visible = false;
      if (tunnelsSystem?.group) tunnelsSystem.group.visible = false;
      if (bridgeSystem?.group) bridgeSystem.group.visible = false;
      if (outerBoroughs?.group) outerBoroughs.group.visible = false;
      if (cloudSystem?.group) cloudSystem.group.visible = false;
      if (natureSystem?.group) natureSystem.group.visible = false;
      if (streetSystem?.group) streetSystem.group.visible = false;
      if (rooftopSystem?.group) rooftopSystem.group.visible = false;
      if (crisisSectors?.group) crisisSectors.group.visible = false;
      if (pedSystem?.group) pedSystem.group.visible = false;
      if (worldPhysics?.group) worldPhysics.group.visible = false;
      if (landTiled) landTiled.setLayerVisible(false);
      if (parksTiled) parksTiled.setLayerVisible(false);
      if (roadsTiled) roadsTiled.setLayerVisible(false);
      if (roadMarkingsTiled) roadMarkingsTiled.setLayerVisible(false);
      if (sidewalksTiled) sidewalksTiled.setLayerVisible(false);
      if (mediansTiled) mediansTiled.setLayerVisible(false);
      for (let bi = 0; bi < buildingChunkMeshes.length; bi++) {
        buildingChunkMeshes[bi].visible = false;
      }
      return;
    }
    if (plazasMesh && !plazasMesh.visible) plazasMesh.visible = true;
    landTiled.setLayerVisible(true);
    parksTiled.setLayerVisible(true);
    roadsTiled.setLayerVisible(true);
    landTiled.updateCulling(cullX, cullZ, groundDist, useFullGround);
    parksTiled.updateCulling(cullX, cullZ, groundDist, useFullGround);
    roadsTiled.updateCulling(cullX, cullZ, groundDist, useFullGround);
    if (roadMarkingsTiled) {
      roadMarkingsTiled.setLayerVisible(showRoadMarkings);
      roadMarkingsTiled.updateCulling(cullX, cullZ, groundDist, useFullGround);
    }
    if (sidewalksTiled) {
      sidewalksTiled.setLayerVisible(showAerialSidewalks);
      sidewalksTiled.updateCulling(cullX, cullZ, groundDist, useFullGround);
    }
    if (mediansTiled) {
      mediansTiled.setLayerVisible(showAerialSidewalks);
      mediansTiled.updateCulling(cullX, cullZ, groundDist, useFullGround);
    }
    // Distance-cull off-sector HeroZone_* mega-batches and non-local island systems in tactical close-up
    if (heroSystem && typeof heroSystem.setDistanceCull === "function") {
      const heroMaxDist = isTacMode
        ? isTacAtlas
          ? 720
          : Math.max(125, tf.span * 1.45)
        : camAGL < 45.0
          ? isIntegratedGpu
            ? 1400
            : 2600
          : Infinity;
      heroSystem.setDistanceCull(cullX, cullZ, heroMaxDist, isTacClose || camAGL > 180.0);
    }
    const isTacLandlocked =
      isTacClose && Math.abs(tf.x) < 1200 && tf.z > -4200 && tf.z < 3400;
    if (piersMesh) piersMesh.visible = !isTacLandlocked;
    if (oceanPlane) oceanPlane.visible = !isTacLandlocked;
    if (lakesMesh) lakesMesh.visible = !isTacClose || tf.z < -1500;
    if (elevatedHighways && elevatedHighways.group) {
      elevatedHighways.group.visible = isTacClose
        ? Math.abs(tf.x) > 780 || tf.z < -4000 || tf.z > 2200
        : true;
    }
    if (tunnelsSystem && tunnelsSystem.group) {
      tunnelsSystem.group.visible = isTacClose
        ? Math.abs(tf.x) > 700 || tf.z > 1800
        : true;
    }
    if (bridgeSystem && bridgeSystem.group) {
      bridgeSystem.group.visible = isTacClose
        ? tf.z > 1300 || tf.x > 550 || tf.z < -5200
        : true;
    }
    if (outerBoroughs && outerBoroughs.group) {
      outerBoroughs.group.visible = isTacClose
        ? Math.abs(tf.x) > 650 || tf.z > 1300 || tf.z < -5200
        : true;
    }
    if (cloudSystem && cloudSystem.group) {
      cloudSystem.group.visible = !isTacClose;
    }

    if (elevGuardrailMesh && elevGuardrailMesh.visible !== showElevGuardrails) {
      elevGuardrailMesh.visible = showElevGuardrails;
    }
    if (elevGuardrailTiled) {
      elevGuardrailTiled.setLayerVisible(showElevGuardrails);
    }
    for (let i = 0; i < elevShadowMeshes.length; i++) {
      if (elevShadowMeshes[i].castShadow !== showFineStreetDetails) {
        elevShadowMeshes[i].castShadow = showFineStreetDetails;
      }
    }
    for (let i = 0; i < elevShadowTiled.length; i++) {
      elevShadowTiled[i].setCastShadow(showFineStreetDetails);
    }
    if (elevatedHighways && elevatedHighways.group && elevatedHighways.group.visible && elevTiledLayers.length > 0) {
      const useFullElev = !isTacMode && camAGL > 140.0;
      const elevDist = isTacMode
        ? isTacAtlas
          ? Math.max(700, tf.span * 2.0)
          : Math.max(260, tf.span * 2.5)
        : isIntegratedGpu
          ? 480.0
          : 750.0;
      for (let i = 0; i < elevTiledLayers.length; i++) {
        elevTiledLayers[i].updateCulling(cullX, cullZ, elevDist, useFullElev);
      }
    }

    if (tinyHeroCullGroups.length > 0) {
      for (let i = 0; i < tinyHeroCullGroups.length; i++) {
        const g = tinyHeroCullGroups[i];
        const dx = camX - g.x;
        const dz = camZ - g.z;
        const shouldVis = dx * dx + dz * dz <= g.maxDistSq;
        if (shouldVis !== g.prevVis) {
          g.prevVis = shouldVis;
          g.obj.visible = shouldVis;
        }
      }
    }

    const sb = typeof sky.getShadowBounds === "function" ? sky.getShadowBounds() : null;
    const isStreetLevel = camAGL < 45.0;
    const effShadowHalf = sb ? (isStreetLevel ? Math.min(sb.halfExtent, 145.0) : sb.halfExtent) : Infinity;
    const minSX = sb ? sb.cx - effShadowHalf : -Infinity;
    const maxSX = sb ? sb.cx + effShadowHalf : Infinity;
    const minSZ = sb ? sb.cz - effShadowHalf : -Infinity;
    const maxSZ = sb ? sb.cz + effShadowHalf : Infinity;

    const cullChunksByDist = isTacMode || isStreetLevel || hEff < 110.0;
    let maxChunkDistSq = Infinity;
    if (cullChunksByDist) {
      let maxDist;
      if (isTacMode) {
        maxDist = isTacAtlas ? Math.max(680, tf.span * 2.1) : Math.max(145, tf.span * 1.65);
      } else if (isStreetLevel) {
        // Street level (camAGL < 45m): strictly <= 2,200m (tighter on iGPU for smooth 60 FPS driving!)
        const st = camAGL <= 25.0 ? 0.0 : (camAGL - 25.0) / 20.0;
        maxDist = isIntegratedGpu ? 850.0 + st * 450.0 : 1450.0 + st * 750.0;
      } else {
        const at = hEff <= 45.0 ? 0.0 : hEff >= 110.0 ? 1.0 : (hEff - 45.0) / 65.0;
        maxDist = 2200.0 + at * 3300.0; // 2,200m @ 45m -> 5,500m @ 110m
      }
      maxChunkDistSq = maxDist * maxDist;
    }

    for (let i = 0; i < buildingChunkMeshes.length; i++) {
      const m = buildingChunkMeshes[i];
      const b = m.userData.bboxXZ;
      if (!b) continue;

      const dx = cullX < b[0] ? b[0] - cullX : cullX > b[1] ? cullX - b[1] : 0.0;
      const dz = cullZ < b[2] ? b[2] - cullZ : cullZ > b[3] ? cullZ - b[3] : 0.0;
      const dSq = dx * dx + dz * dz;

      const shouldVis = !cullChunksByDist || dSq <= maxChunkDistSq;
      if (m.visible !== shouldVis) m.visible = shouldVis;

      if (shouldVis) {
        m.renderOrder =
          dSq <= 122500.0 ? -4 : dSq <= 562500.0 ? -3 : dSq <= 1440000.0 ? -2 : -1;
      }

      if (sb) {
        const inShadowBox = b[1] >= minSX && b[0] <= maxSX && b[3] >= minSZ && b[2] <= maxSZ;
        const shouldCast = shouldVis && inShadowBox;
        if (m.castShadow !== shouldCast) m.castShadow = shouldCast;
      }
    }

    applyStreetLevelZoneCulling(camX, camZ, camAGL, hEff, sb);

    if (!sb) return;
    for (let i = 0; i < shadowCullGroups.length; i++) {
      const g = shadowCullGroups[i];
      const r = g.r;
      const shouldCast =
        g.x + r >= minSX && g.x - r <= maxSX && g.z + r >= minSZ && g.z - r <= maxSZ;
      if (shouldCast !== g.prevCast) {
        g.prevCast = shouldCast;
        const meshes = g.meshes;
        for (let j = 0; j < meshes.length; j++) {
          meshes[j].castShadow = shouldCast;
        }
      }
    }
  }

  // ---------- 11. Pure GTA-6 Minimalist AAA UI Wiring (`#hud-root`) ----------
  const taxiBanner = document.getElementById("taxi-banner");
  const taxiStatusText = document.getElementById("taxi-status-text");
  const exportModal = document.getElementById("export-modal");
  const exportStatus = document.getElementById("export-status");

  function syncAllUiMode(m) {
    const activeMode = isDriving() ? "drive" : isOnFoot() ? "character" : m;
    if (taxiBanner) taxiBanner.classList.toggle("hidden", activeMode !== "taxi");
    if (minimalChrome) minimalChrome.setMode(activeMode);
    if (studioDrawer) studioDrawer.setState({ mode: activeMode === "character" ? "street" : activeMode });
    if (radialWheel) {
      radialWheel.setState({
        mode: activeMode === "character" ? "street" : activeMode,
        vehicleType: playerVehicle.getVehicleType(),
        drivingCameraMode: playerVehicle.getCameraMode(),
      });
    }
    if (gtaRadar) gtaRadar.setDriving(activeMode === "drive");
  }

  function setHour(h, cancelGlide = true) {
    if (cancelGlide) hourGlide = null;
    currentHour = THREE.MathUtils.clamp(h, 0, 24);
    if (minimalChrome) minimalChrome.setTime(currentHour);
    if (studioDrawer) studioDrawer.setState({ hour: currentHour });
    if (radialWheel) radialWheel.setState({ hour: currentHour });
    sky.invalidateShadows();
    applySkyState();
  }

  function startHourGlide(targetHour, duration = 0.85) {
    if (Math.abs(currentHour - targetHour) < 0.02) {
      setHour(targetHour, true);
      return;
    }
    hourGlide = {
      startHour: currentHour,
      targetHour,
      t: 0,
      duration,
    };
  }

  function normalizeWeatherKey(w) {
    if (!w) return "golden";
    const key = String(w).trim().toLowerCase();
    if (key === "golden_hour") return "golden";
    if (key === "rain" || key === "midnight_rain") return "neon_rain";
    return MOOD_PRESETS[key] || STUDIO_WEATHER_HINTS[key] ? key : null;
  }

  function setWeather(w, glideToDefaultHour = false) {
    const nextWeather = normalizeWeatherKey(w);
    if (!nextWeather) return;
    currentWeather = nextWeather;
    if (minimalChrome) minimalChrome.setWeather(currentWeather);
    if (studioDrawer) studioDrawer.setState({ weather: currentWeather });
    if (radialWheel) radialWheel.setState({ weather: currentWeather });
    if (glideToDefaultHour && MOOD_PRESETS[currentWeather]?.defaultHour !== undefined) {
      startHourGlide(MOOD_PRESETS[currentWeather].defaultHour, 0.8);
    }
    sky.invalidateShadows();
    applySkyState();
  }

  function setQuality(q) {
    if (!STUDIO_QUALITY_HINTS[q]) return;
    currentQuality = q;
    if (typeof postProcess.setAutoShedCinematic === "function") {
      postProcess.setAutoShedCinematic(false);
    }
    if (typeof postProcess.setAutoFastCrisp === "function") {
      postProcess.setAutoFastCrisp(Boolean(isIntegratedGpu && currentQuality === "high"));
    }
    if (typeof postProcess.setAutoBypassComposer === "function") {
      postProcess.setAutoBypassComposer(false);
    }
    lowHeadroomSec = 0;
    highHeadroomSec = 0;
    currentMaxDpr = computeOptimalMaxDpr(
      window.innerWidth,
      window.innerHeight,
      window.devicePixelRatio,
      currentQuality
    );
    postProcess.setQuality(currentQuality);
    framePacer.applyScaleToRenderer(
      renderer,
      postProcess,
      window.innerWidth,
      window.innerHeight,
      currentMaxDpr,
      currentQuality
    );
    if (studioDrawer) studioDrawer.setState({ quality: currentQuality });
    sky.invalidateShadows();
    applySkyState();
  }

  function setSyncMode(mode) {
    const applied = framePacer.setSyncMode(mode);
    if (applied === "unlocked") {
      framePacer.resetRenderScale();
      framePacer.applyScaleToRenderer(
        renderer,
        postProcess,
        window.innerWidth,
        window.innerHeight,
        currentMaxDpr,
        currentQuality
      );
    }
    if (studioDrawer) {
      studioDrawer.setState({
        syncMode: applied,
        fpsLocked: framePacer.isLocked(),
        targetFps: framePacer.getTargetFps(),
        displayHz: framePacer.getDisplayHz(),
        harmonicDivisor: framePacer.getHarmonicDivisor(),
      });
    }
    return applied;
  }

  function setLocked60(locked) {
    const nextMode = Boolean(locked) ? "lock60" : "unlocked";
    setSyncMode(nextMode);
    return framePacer.isLocked();
  }

  function setRuler(active) {
    rulerActive = Boolean(active);
    if (rulerActive && demolitionMode) setDemolitionMode(false);
    if (rulerBanner) rulerBanner.classList.toggle("hidden", !rulerActive);
    if (studioDrawer) studioDrawer.setState({ rulerOn: rulerActive });
    if (rulerActive && isOnFoot()) {
      exitCharacterMode("orbit");
    } else if (rulerActive && isDriving()) {
      exitDrivingMode("orbit");
    } else if (rulerActive && camCtrl.getMode() === "taxi") {
      camCtrl.setMode("orbit");
    }
    if (!rulerActive) clearRuler();
  }

  // Zero-GC scanner for nearby enterable / hijackable vehicles while On Foot
  const _nearCarOut = {
    source: "",
    isOwnCar: false,
    id: -1,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    vehicleSpecId: "taxi",
    label: "",
    dist: Infinity,
  };

  function scanNearestEnterableCar(px, pz) {
    let bestDist = Infinity;
    let found = false;

    // (a) Player's own parked car on the street (re-enter with F!)
    if (playerVehicle && typeof playerVehicle.getParkedState === "function") {
      const ps = playerVehicle.getParkedState();
      if (ps && ps.parked) {
        const d = Math.hypot(ps.x - px, ps.z - pz);
        if (d <= 8.0 && d < bestDist) {
          bestDist = d;
          found = true;
          _nearCarOut.source = "own";
          _nearCarOut.isOwnCar = true;
          _nearCarOut.id = -1;
          _nearCarOut.x = ps.x;
          _nearCarOut.y = ps.y;
          _nearCarOut.z = ps.z;
          _nearCarOut.yaw = ps.headingRad;
          _nearCarOut.vehicleSpecId = ps.vehicleType;
          _nearCarOut.label = ps.label || "我的座驾";
          _nearCarOut.dist = d;
        }
      }
    }

    // (b) Live AI traffic cars (`natureSystem.findNearestCarjackTarget`)
    if (natureSystem && typeof natureSystem.findNearestCarjackTarget === "function") {
      const tr = natureSystem.findNearestCarjackTarget(px, pz, 8.0);
      if (tr && Number.isFinite(tr.dist) && tr.dist < bestDist) {
        bestDist = tr.dist;
        found = true;
        _nearCarOut.source = "traffic";
        _nearCarOut.isOwnCar = false;
        _nearCarOut.id = tr.id;
        _nearCarOut.x = tr.x;
        _nearCarOut.y = tr.y;
        _nearCarOut.z = tr.z;
        _nearCarOut.yaw = tr.yaw;
        _nearCarOut.vehicleSpecId = tr.vehicleSpecId || "taxi";
        _nearCarOut.label = tr.label || "NYC 车辆";
        _nearCarOut.dist = tr.dist;
      }
    }

    // (c) Curbside parked cars (`streetSystem.findNearestParkedCar`)
    if (streetSystem && typeof streetSystem.findNearestParkedCar === "function") {
      const pk = streetSystem.findNearestParkedCar(px, pz, 7.0);
      if (pk && Number.isFinite(pk.dist) && pk.dist < bestDist) {
        bestDist = pk.dist;
        found = true;
        _nearCarOut.source = "parked";
        _nearCarOut.isOwnCar = false;
        _nearCarOut.id = pk.id;
        _nearCarOut.x = pk.x;
        _nearCarOut.y = pk.y;
        _nearCarOut.z = pk.z;
        _nearCarOut.yaw = pk.yaw;
        _nearCarOut.vehicleSpecId = pk.vehicleSpecId || "taxi";
        _nearCarOut.label = pk.label || "路边车辆";
        _nearCarOut.dist = pk.dist;
      }
    }

    return found ? _nearCarOut : null;
  }

  function enterCharacterMode(pos = null) {
    if (rulerActive) setRuler(false);
    if (demolitionMode) setDemolitionMode(false);
    closeInspector();
    if (exportModal) exportModal.classList.add("hidden");
    if (radialWheel) radialWheel.close();
    if (worldMapModal) worldMapModal.close();
    drivingAudio.initOnGesture();

    let spawnX;
    let spawnZ;
    let spawnYaw = 0;
    let spawnYHint = null;

    if (pos && typeof pos === "object") {
      if (Array.isArray(pos) && pos.length >= 2) {
        spawnX = Number(pos[0]);
        spawnZ = Number(pos[1]);
        if (Number.isFinite(pos[2])) spawnYaw = Number(pos[2]);
      } else if (Number.isFinite(pos.lat) && Number.isFinite(pos.lon)) {
        const lp = latLonToLocal(pos.lat, pos.lon);
        spawnX = lp.x;
        spawnZ = lp.z;
        if (Number.isFinite(pos.yaw)) spawnYaw = pos.yaw;
      } else if (Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
        spawnX = pos.x;
        spawnZ = pos.z;
        if (Number.isFinite(pos.yaw)) spawnYaw = pos.yaw;
        if (Number.isFinite(pos.y)) spawnYHint = pos.y;
      }
    }

    // Exiting Driving Mode cleanly with `F` or `G`: parks the Tripo car visibly RIGHT THERE on the street!
    if (isDriving()) {
      const parked = playerVehicle.parkOnStreet();
      parkedPlayerCar = parked;
      drivingHud.setVisible(false);
      if (natureSystem) natureSystem.interactWithPlayerCar(null);
      if (pedSystem) pedSystem.interactWithPlayerCar(null);
      updateStreetHeadlights(surfaceMaterials, ZERO_HEADLIGHT_POS, DEFAULT_HEADLIGHT_DIR, false);
      drivingAudio.update(INACTIVE_AUDIO_TELEMETRY, 1 / 60);
      if (!Number.isFinite(spawnX) || !Number.isFinite(spawnZ)) {
        spawnX = parked.leftDoorX;
        spawnZ = parked.leftDoorZ;
        spawnYaw = parked.headingRad;
        spawnYHint = parked.y;
      }
    }

    if (!Number.isFinite(spawnX) || !Number.isFinite(spawnZ)) {
      const refX = camCtrl.orbit.target.x;
      const refZ = camCtrl.orbit.target.z;
      const refGround = terrain.sample(refX, refZ);
      const overLand =
        Number.isFinite(refGround) &&
        refGround > 0.35 &&
        refX > -4200 &&
        refX < 6200 &&
        refZ > -14500 &&
        refZ < 6200;
      spawnX = overLand ? refX : FIFTH_42_FALLBACK.x;
      spawnZ = overLand ? refZ : FIFTH_42_FALLBACK.z;
      camera.getWorldDirection(_skyLookDir);
      spawnYaw = Math.atan2(_skyLookDir.x, _skyLookDir.z);
    }

    // Nudge out of any solid building wall if spawning from aerial target center (skip when underground inside subway!)
    const isSubwaySpawn = Number.isFinite(spawnYHint) && spawnYHint < terrain.sample(spawnX, spawnZ) - 2.0;
    const colFix = { hit: false, pushX: 0, pushZ: 0, nx: 0, nz: 0 };
    if (!isSubwaySpawn && playerVehicle && typeof playerVehicle.resolveCharacterCollision === "function") {
      const gy = terrain.sample(spawnX, spawnZ) + 0.44;
      for (let k = 0; k < 4; k++) {
        const hit = playerVehicle.resolveCharacterCollision(spawnX, spawnZ, gy, 0.75, colFix);
        if (!hit || !hit.hit) break;
        spawnX += hit.pushX;
        spawnZ += hit.pushZ;
      }
    }

    if (camCtrl.getMode() !== "orbit") camCtrl.setMode("orbit");
    camCtrl.orbit.enabled = false;

    const ws = gtaWeapons.getWeaponState();
    playerCharacter.setWeapon(ws.id);
    const st = playerCharacter.enterMode(spawnX, spawnZ, spawnYaw, spawnYHint);
    document.body.classList.add("nyc-character-active");
    camCtrl.orbit.target.set(st.x, st.y + 1.4, st.z);

    syncAllUiMode("character");
    sky.keepCentered(camera.position);
    cloudSystem.keepCentered(camera.position);
    sky.invalidateShadows();
    forceShadowNow = true;
    applySkyState();
    updateShadowCulling();
    if (natureSystem) natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
    return st;
  }

  function exitCharacterMode(nextMode = "orbit") {
    isPrimaryFireHeld = false;
    if (!isOnFoot()) {
      if (nextMode && nextMode !== "drive" && nextMode !== "character") {
        camCtrl.setMode(nextMode);
        syncAllUiMode(camCtrl.getMode());
      }
      return;
    }
    const st = playerCharacter.getState();
    const cx = Number.isFinite(st.x) ? st.x : 0;
    const cy = Number.isFinite(st.y) ? st.y : terrain.sample(cx, 0) + 0.44;
    const cz = Number.isFinite(st.z) ? st.z : 0;
    const yaw = Number.isFinite(st.yaw) ? st.yaw : 0;

    if (typeof document !== "undefined" && document.pointerLockElement === canvas && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch (_) {}
    }

    playerCharacter.exitMode();
    document.body.classList.remove("nyc-character-active");

    if (nextMode === "drive") {
      return;
    }

    camera.fov = 48;
    camera.updateProjectionMatrix();
    const targetMode = nextMode && nextMode !== "character" ? nextMode : "orbit";
    if (targetMode === "orbit") {
      camera.position.set(
        cx - Math.sin(yaw) * 75 + 32,
        Math.max(cy + 52, 42),
        cz - Math.cos(yaw) * 75 + 32
      );
      camera.lookAt(cx, cy + 4, cz);
      camCtrl.setMode("orbit");
      camCtrl.orbit.target.set(cx, cy + 4, cz);
      camCtrl.orbit.update();
    } else {
      camCtrl.orbit.target.set(cx, cy + 3, cz);
      camCtrl.setMode(targetMode);
    }

    syncAllUiMode(camCtrl.getMode());
    sky.keepCentered(camera.position);
    cloudSystem.keepCentered(camera.position);
    sky.invalidateShadows();
    forceShadowNow = true;
    applySkyState();
    updateShadowCulling();
    if (natureSystem) natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
    syncRadioUiState();
  }

  function hijackNearestCar() {
    if (!isOnFoot()) {
      return { ok: false, reason: "not_on_foot" };
    }
    const st = playerCharacter.getState();
    const near = scanNearestEnterableCar(st.x, st.z);
    if (!near) {
      if (gtaHud) gtaHud.showToast("附近 8m 内暂无可上车 / 抢夺的车辆", "info", 1800);
      return { ok: false, reason: "no_vehicle_nearby" };
    }

    if (near.source === "own") {
      exitCharacterMode("drive");
      enterDrivingMode({
        vehicleType: near.vehicleSpecId,
        x: near.x,
        y: near.y,
        z: near.z,
        heading: near.yaw,
      });
      return { ok: true, source: "own", vehicleSpecId: playerVehicle.getVehicleType(), x: near.x, z: near.z };
    }

    if (near.source === "traffic" && natureSystem && typeof natureSystem.hijackTrafficVehicle === "function") {
      const hj = natureSystem.hijackTrafficVehicle(near.id);
      if (!hj || !hj.ok) return { ok: false, reason: "hijack_failed" };
      if (gtaGameplay) gtaGameplay.notifyCarjack({ x: hj.x, z: hj.z }, hj.vehicleSpecId);
      exitCharacterMode("drive");
      enterDrivingMode({
        vehicleType: hj.vehicleSpecId,
        x: hj.x,
        y: hj.y,
        z: hj.z,
        heading: hj.yaw,
      });
      if (drivingHud) drivingHud.triggerImpactToast({ type: "carjack", label: `🚗 强行征用 ${hj.label || "NYC 车辆"}!` });
      return { ok: true, source: "traffic", vehicleSpecId: playerVehicle.getVehicleType(), x: hj.x, z: hj.z };
    }

    if (near.source === "parked" && streetSystem && typeof streetSystem.hijackParkedCar === "function") {
      const hj = streetSystem.hijackParkedCar(near.id);
      if (!hj || !hj.ok) return { ok: false, reason: "hijack_failed" };
      hijackedParkedSpots.push(hj.x, hj.z);
      if (gtaGameplay) gtaGameplay.notifyCarjack({ x: hj.x, z: hj.z }, hj.vehicleSpecId);
      exitCharacterMode("drive");
      enterDrivingMode({
        vehicleType: hj.vehicleSpecId,
        x: hj.x,
        y: hj.y,
        z: hj.z,
        heading: hj.yaw,
      });
      if (drivingHud) drivingHud.triggerImpactToast({ type: "carjack", label: `🚗 撬锁开走 ${hj.label || "路边车辆"}!` });
      return { ok: true, source: "parked", vehicleSpecId: playerVehicle.getVehicleType(), x: hj.x, z: hj.z };
    }

    return { ok: false, reason: "hijack_unavailable" };
  }

  function enterDrivingMode(opts = null) {
    const o = opts && typeof opts === "object" ? opts : null;
    if (rulerActive) setRuler(false);
    if (demolitionMode) setDemolitionMode(false);
    closeInspector();
    if (exportModal) exportModal.classList.add("hidden");
    if (radialWheel) radialWheel.close();
    if (worldMapModal) worldMapModal.close();

    // If entering Driving Mode from On-Foot Character Mode, preserve protagonist position!
    let charSpawnFallback = null;
    if (isOnFoot()) {
      const cs = playerCharacter.getState();
      charSpawnFallback = { x: cs.x, z: cs.z, yaw: cs.yaw };
      exitCharacterMode("drive");
    }
    parkedPlayerCar = null;

    // Exit Fly / Street / Tour / Taxi cleanly and yield camera ownership to playerVehicle
    const isCrisisVeh = Boolean(o && o.crisisVehicle);
    crisisVehicleMode = isCrisisVeh;
    if (!isCrisisVeh && legacyGtaEnabled && typeof ensureLegacyWorldHydrated === "function") {
      ensureLegacyWorldHydrated();
    }
    if (camCtrl.getMode() !== "orbit") {
      camCtrl.setMode("orbit");
    }
    camCtrl.orbit.enabled = false;
    drivingAudio.initOnGesture();

    if (o && o.vehicleType) {
      playerVehicle.setVehicleType(o.vehicleType);
      drivingHud.setVehicleType(playerVehicle.getVehicleType());
    }
    if (o && o.cameraMode) {
      playerVehicle.setCameraMode(o.cameraMode);
      drivingHud.setCameraMode(playerVehicle.getCameraMode());
    }

    if (o && Number.isFinite(o.x) && Number.isFinite(o.z)) {
      playerVehicle.teleport(
        o.x,
        o.z,
        Number.isFinite(o.heading) ? o.heading : undefined,
        Number.isFinite(o.y) ? o.y : Number.isFinite(o.yHint) ? o.yHint : null
      );
    } else if (o && Number.isFinite(o.lat) && Number.isFinite(o.lon)) {
      const lp = latLonToLocal(o.lat, o.lon);
      playerVehicle.teleport(
        lp.x,
        lp.z,
        Number.isFinite(o.heading) ? o.heading : undefined,
        Number.isFinite(o.y) ? o.y : Number.isFinite(o.yHint) ? o.yHint : null
      );
    } else if (charSpawnFallback) {
      playerVehicle.resetToNearestRoad(charSpawnFallback.x, charSpawnFallback.z);
    } else if (!isDriving()) {
      const refX = camCtrl.orbit.target.x;
      const refZ = camCtrl.orbit.target.z;
      const refGround = terrain.sample(refX, refZ);
      const overManhattanLand =
        Number.isFinite(refGround) &&
        refGround > 0.35 &&
        refX > -4200 &&
        refX < 6200 &&
        refZ > -14500 &&
        refZ < 6200;
      const spawnX = overManhattanLand ? refX : FIFTH_42_FALLBACK.x;
      const spawnZ = overManhattanLand ? refZ : FIFTH_42_FALLBACK.z;
      playerVehicle.resetToNearestRoad(spawnX, spawnZ);
    }

    playerVehicle.setActive(true);
    drivingHud.setVisible(!isCrisisVeh);
    syncAllUiMode("drive");

    const nf = sky.getNightFactor();
    const tel = playerVehicle.step(1 / 60, nf);
    camCtrl.orbit.target.set(tel.x, tel.y, tel.z);
    drivingHud.update(tel);
    const hl = playerVehicle.getHeadlightState();
    updateStreetHeadlights(surfaceMaterials, hl.pos, hl.dir, hl.active);
    sky.keepCentered(camera.position);
    cloudSystem.keepCentered(camera.position);
    sky.invalidateShadows();
    forceShadowNow = true;
    applySkyState();
    updateShadowCulling();
    if (natureSystem) natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
    syncRadioUiState();
    compileVehicleRigOnce(playerVehicle.getVehicleType(), playerVehicle.getRigSource());
    return tel;
  }

  function exitDrivingMode(nextMode = "orbit") {
    if (!isDriving()) {
      if (nextMode && nextMode !== camCtrl.getMode()) camCtrl.setMode(nextMode);
      syncAllUiMode(camCtrl.getMode());
      return;
    }
    const tel = playerVehicle.getTelemetry();
    const carX = Number.isFinite(tel.x) ? tel.x : 0;
    const carY = Number.isFinite(tel.y) ? tel.y : terrain.sample(carX, 0) + 0.44;
    const carZ = Number.isFinite(tel.z) ? tel.z : 0;
    const heading = Number.isFinite(tel.headingRad) ? tel.headingRad : 0;

    playerVehicle.setActive(false);
    crisisVehicleMode = false;
    drivingHud.setVisible(false);
    if (natureSystem) natureSystem.interactWithPlayerCar(null);
    if (pedSystem) pedSystem.interactWithPlayerCar(null);
    updateStreetHeadlights(surfaceMaterials, ZERO_HEADLIGHT_POS, DEFAULT_HEADLIGHT_DIR, false);
    drivingAudio.update(INACTIVE_AUDIO_TELEMETRY, 1 / 60);

    camera.fov = 48;
    camera.updateProjectionMatrix();

    const targetMode = nextMode && nextMode !== "drive" ? nextMode : "orbit";
    if (targetMode === "orbit") {
      camera.position.set(
        carX - Math.sin(heading) * 90 + 42,
        Math.max(carY + 62, 48),
        carZ - Math.cos(heading) * 90 + 42
      );
      camera.lookAt(carX, carY + 6, carZ);
      camCtrl.setMode("orbit");
      camCtrl.orbit.target.set(carX, carY + 6, carZ);
      camCtrl.orbit.update();
    } else {
      camCtrl.orbit.target.set(carX, carY + 4, carZ);
      camCtrl.setMode(targetMode);
    }

    syncAllUiMode(camCtrl.getMode());
    sky.keepCentered(camera.position);
    cloudSystem.keepCentered(camera.position);
    sky.invalidateShadows();
    forceShadowNow = true;
    applySkyState();
    updateShadowCulling();
    if (natureSystem) natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
    syncRadioUiState();
  }

  // Instantiate Pure GTA-6 Minimalist UI Suite inside `#hud-root`
  gtaRadar = createGtaRadar({
    container: hudRoot,
    headingConvention: "posZ_ccw",
    onOpenMap: () => {
      if (radialWheel) radialWheel.close();
      if (studioDrawer) studioDrawer.close();
      closeInspector();
      ensureBuildingMetaLoaded();
      if (worldMapModal) worldMapModal.open(false);
    },
    onWaypointChange: (wp, route) => {
      if (worldMapModal) {
        worldMapModal.setWaypointState(
          wp ? { ...wp, distanceM: wp.distanceM ?? route?.distanceM } : null
        );
      }
    },
    onWaypointArrive: (wp) => {
      if (worldMapModal) worldMapModal.setWaypointState(null);
      if (minimalChrome) {
        minimalChrome.showArrivalCard({
          title: "已抵达目的地",
          eyebrow: wp?.label ? `GPS 导航完成 · ${wp.label}` : "GPS 导航完成",
          elevated: false,
        });
      }
    },
  });

  // Pre-bake 2048x4096 Manhattan vector tactical map & 5,210-node A* GPS router right after Stage-1 load!
  const _radarBakeT0 = performance.now();
  gtaRadar.bakeMapData({
    landGeo,
    parksGeo,
    lakesGeo,
    trafficGraph: trafficGraphRaw,
    elevatedRoads: elevatedHighways?.getRawData?.() || null,
    bldgIndex,
    landmarks: heroRecords,
  });
  bootMetrics.radarBakeMs = Math.round(performance.now() - _radarBakeT0);

  minimalChrome = createMinimalChrome({
    container: hudRoot,
    initialHour: currentHour,
    initialWeather: currentWeather,
    initialMode: "tactical",
    onToggleTactical: () => {
      if (isOnFoot()) exitCharacterMode("tactical");
      else if (isDriving()) exitDrivingMode("tactical");
      else {
        const s = crisisSectors.getSector(crisisSectors.getActiveSectorId());
        camCtrl.setTacticalPose(s.x, s.z, { yaw: s.yaw, pitch: s.pitch, span: s.span });
      }
      syncAllUiMode(camCtrl.getMode());
    },
    onToggleCharacter: () => {
      if (radialWheel) radialWheel.close();
      if (worldMapModal) worldMapModal.close();
      if (isOnFoot()) exitCharacterMode("orbit");
      else enterCharacterMode();
    },
    onToggleSmartphone: () => {
      if (gtaSmartphone) gtaSmartphone.toggle();
    },
    onOpenWheel: () => {
      if (worldMapModal) worldMapModal.close();
      if (gtaSmartphone) gtaSmartphone.close();
      closeInspector();
      if (radialWheel) radialWheel.toggle();
    },
    onOpenMap: () => {
      if (radialWheel) radialWheel.close();
      if (studioDrawer) studioDrawer.close();
      if (gtaSmartphone) gtaSmartphone.close();
      closeInspector();
      if (worldMapModal) worldMapModal.toggle();
    },
    onToggleStudio: () => {
      if (radialWheel) radialWheel.close();
      if (worldMapModal) worldMapModal.close();
      if (gtaSmartphone) gtaSmartphone.close();
      closeInspector();
      if (studioDrawer) studioDrawer.toggle();
    },
    onEnterDrive: () => {
      if (demolitionMode) setDemolitionMode(false);
      if (radialWheel) radialWheel.close();
      if (worldMapModal) worldMapModal.close();
      enterDrivingMode();
    },
    onToggleDemolition: () => {
      if (isOnFoot() && !demolitionMode) exitCharacterMode("orbit");
      if (isDriving() && !demolitionMode) exitDrivingMode("orbit");
      setDemolitionMode(!demolitionMode);
    },
    onRestoreBuildings: () => {
      roadCraters.restoreAll();
      ManhattanGameAPI.restoreAll();
    },
  });

  tacticalHud = createTacticalHud({
    container: hudRoot,
    sectors: crisisSectors.sectors,
    onSelectSector: (sid) => enterCrisisSector(sid),
    onOpenStrategicMap: () => {
      if (radialWheel) radialWheel.close();
      if (studioDrawer) studioDrawer.close();
      if (gtaSmartphone) gtaSmartphone.close();
      closeInspector();
      if (worldMapModal) worldMapModal.toggle();
    },
    onSelectSquad: (idx, additive) => tacticalUnits.selectSquad(idx, additive),
    onPossessSquad: (idx, mode) => enterMobileSquadPossession(idx, mode || "fps"),
    onExitPossession: () => exitMobileSquadPossession(),
    onToggleViewMode: () => {
      if (playerCharacter && typeof playerCharacter.toggleViewMode === "function") {
        playerCharacter.toggleViewMode();
      }
    },
    onSubwayTransfer: (portal) => {
      if (portal?.pairedSectorId) enterCrisisSector(portal.pairedSectorId);
    },
    onAction: (act) => {
      if (
        act === "artillery" ||
        act === "barricade" ||
        act === "mine" ||
        act === "clear" ||
        act === "airdrop_supply" ||
        act === "airdrop_humvee" ||
        act === "airdrop_tank" ||
        act === "airdrop_gunship"
      ) {
        setTacticalOrder(act);
      } else if (act === "escort") {
        assignEscortToSelectedMobile();
      } else if (act === "demolition") {
        tacticalOrderMode = "";
        setDemolitionMode(!demolitionMode);
        tacticalHud.setActiveOrder("", demolitionMode);
      } else if (act === "chopper") {
        const tf = camCtrl.getTacticalFocus();
        tacticalUnits.summonChopperSupport(tf.x, tf.z);
      } else if (act === "restore") {
        resetCurrentCrisisSector();
      }
    },
    onNextWave: () => {
      if (zombieHorde) zombieHorde.spawnNextWave();
    },
    onTogglePause: () => {
      setTacticalPaused(!tacticalPaused);
    },
  });

  gtaHud = createGtaHud({
    container: hudRoot,
    gameplay: gtaGameplay,
    onQuickAmmoRefill: () => {
      drivingAudio.initOnGesture();
      if (gtaGameplay && typeof gtaGameplay.quickRefillAmmo === "function") {
        gtaGameplay.quickRefillAmmo();
      }
    },
    onToggleShop: () => {
      if (gtaSmartphone && typeof gtaSmartphone.toggleShop === "function") {
        gtaSmartphone.toggleShop();
      }
    },
    onCrateTick: (speed01) => {
      drivingAudio.initOnGesture();
      if (typeof drivingAudio.playCrateTickSfx === "function") {
        drivingAudio.playCrateTickSfx(speed01);
      }
    },
    onCrateLanded: (reveal) => {
      drivingAudio.initOnGesture();
      if (typeof drivingAudio.playCrateOpenSfx === "function") {
        drivingAudio.playCrateOpenSfx((reveal && (reveal.csgoTier || reveal.rarity)) || "RARE");
      }
      if (reveal && reveal.cashBonus > 0 && gtaHud && typeof gtaHud.showCashDelta === "function") {
        gtaHud.showCashDelta(reveal.cashBonus, reveal.csgoTier === "gold" ? "gold" : "");
      }
    },
    onReopenCrate: (crateId) => {
      drivingAudio.initOnGesture();
      return gtaGameplay && typeof gtaGameplay.openSupplyCrate === "function"
        ? gtaGameplay.openSupplyCrate(crateId)
        : { ok: false };
    },
    onCrateModalOpenChange: (open) => {
      if (open) {
        isPrimaryFireHeld = false;
        if (playerCharacter && typeof playerCharacter.exitPointerLock === "function") {
          playerCharacter.exitPointerLock();
        }
      }
    },
  });

  gtaSmartphone = createGtaSmartphone({
    container: hudRoot,
    gameplay: gtaGameplay,
    bindKeys: false,
    onQuickAmmoRefill: () => {
      // Fallback only invoked by gtaSmartphone if gameplay didn't handle refill (zero double-trigger!)
      applyAmmoRefillOpts(false);
      syncHudAmmoSnapshotNow();
    },
    onBuyUpgrade: (_id, res) => {
      // Read-only post-hook (gtaSmartphone already calls gameplay.buyUpgrade — zero double-trigger!)
      if (res && res.ok && res.upgradesState) {
        syncOwnedUpgrades(res.upgradesState, false);
      }
    },
    onOpenCrate: (_id, res) => {
      // Read-only post-hook (gtaSmartphone already calls gameplay.openSupplyCrate — zero double-trigger!)
      if (res && res.ok) {
        syncHudAmmoSnapshotNow();
      }
    },
    onToggleLegacyGta: (on) => {
      legacyGtaEnabled = Boolean(on);
      if (legacyGtaEnabled && typeof ensureLegacyWorldHydrated === "function") ensureLegacyWorldHydrated();
      if (gtaHud && typeof gtaHud.setCrisisMode === "function") gtaHud.setCrisisMode(!legacyGtaEnabled);
      if (minimalChrome && typeof minimalChrome.setLegacyGtaVisible === "function") {
        minimalChrome.setLegacyGtaVisible(legacyGtaEnabled);
      }
      syncCrisisWorldIsolation();
    },
    onOpenChange: (open) => {
      document.body.classList.toggle("nyc-phone-open", open);
      if (minimalChrome && typeof minimalChrome.setSmartphoneOpen === "function") {
        minimalChrome.setSmartphoneOpen(open);
      }
      if (open) {
        isPrimaryFireHeld = false;
        closeInspector();
        if (radialWheel) radialWheel.close();
        if (worldMapModal) worldMapModal.close();
        if (studioDrawer) studioDrawer.close();
        if (playerCharacter && typeof playerCharacter.exitPointerLock === "function") {
          playerCharacter.exitPointerLock();
        } else if (typeof document !== "undefined" && document.pointerLockElement === canvas && document.exitPointerLock) {
          try {
            document.exitPointerLock();
          } catch (_) {}
        }
      }
    },
    onTeleportTo: (dest) => {
      if (!dest || !Number.isFinite(dest.x) || !Number.isFinite(dest.z)) return;
      if (gtaSmartphone) gtaSmartphone.close();
      if (isDriving()) {
        playerVehicle.resetToNearestRoad(dest.x, dest.z);
        const tel = playerVehicle.getTelemetry();
        camCtrl.orbit.target.set(tel.x, tel.y, tel.z);
        sky.invalidateShadows();
        forceShadowNow = true;
      } else {
        enterCharacterMode({ x: dest.x, z: dest.z });
      }
      if (minimalChrome && dest.label) {
        minimalChrome.showArrivalCard({
          eyebrow: dest.type === "property" ? "DYNASTY 8 · SAFEHOUSE" : "NYC MISSION TARGET",
          title: dest.label,
        });
      }
    },
  });

  radialWheel = createRadialWheel({
    container: hudRoot,
    vehicleCatalog: playerVehicle.getVehicleCatalog(),
    initialVehicle: playerVehicle.getVehicleType(),
    initialMode: "orbit",
    initialDrivingCamera: playerVehicle.getCameraMode(),
    initialHour: currentHour,
    initialWeather: currentWeather,
    onSelectVehicle: (id) => {
      if (isDriving()) {
        playerVehicle.setVehicleType(id);
        drivingHud.setVehicleType(playerVehicle.getVehicleType());
      } else {
        enterDrivingMode({ vehicleType: id });
      }
      syncAllUiMode(isDriving() ? "drive" : camCtrl.getMode());
    },
    onSelectCamera: ({ mode, drivingCameraMode }) => {
      if (mode === "drive") {
        enterDrivingMode(drivingCameraMode ? { cameraMode: drivingCameraMode } : null);
      } else if (isOnFoot()) {
        exitCharacterMode(mode);
      } else if (isDriving()) {
        exitDrivingMode(mode);
      } else {
        camCtrl.setMode(mode);
      }
      syncAllUiMode(isDriving() ? "drive" : isOnFoot() ? "character" : camCtrl.getMode());
    },
    onSelectMood: ({ id, hour, weather }) => {
      setWeather(weather || id, false);
      if (Number.isFinite(hour)) startHourGlide(hour, 0.72);
    },
    onSetTime: (hour) => {
      setHour(hour, true);
    },
    onFastTravel: (zone) => {
      if (!zone) return;
      if (zone.driveHere) {
        enterDrivingMode({ x: zone.x, z: zone.z });
      } else {
        if (isOnFoot()) exitCharacterMode("orbit");
        if (isDriving()) exitDrivingMode("orbit");
        else if (camCtrl.getMode() !== "orbit") camCtrl.setMode("orbit");
        const baseY = terrain.sample(zone.x, zone.z) + 0.44;
        const off = Array.isArray(zone.camOffset) ? zone.camOffset : [420, 290, 500];
        camCtrl.flyTo([zone.x, baseY + (zone.lookElev || 110), zone.z], off, 1.35);
      }
      if (minimalChrome && zone.label) {
        minimalChrome.showArrivalCard({
          title: zone.label,
          eyebrow: "MANHATTAN · FAST TRAVEL",
        });
      }
    },
    onToggleLegacyGta: (on) => {
      legacyGtaEnabled = Boolean(on);
      if (legacyGtaEnabled && typeof ensureLegacyWorldHydrated === "function") ensureLegacyWorldHydrated();
      if (gtaHud && typeof gtaHud.setCrisisMode === "function") gtaHud.setCrisisMode(!legacyGtaEnabled);
      if (minimalChrome && typeof minimalChrome.setLegacyGtaVisible === "function") {
        minimalChrome.setLegacyGtaVisible(legacyGtaEnabled);
      }
      syncCrisisWorldIsolation();
    },
    onOpenChange: (open) => {
      if (open) {
        isPrimaryFireHeld = false;
        closeInspector();
        if (playerCharacter && typeof playerCharacter.exitPointerLock === "function") {
          playerCharacter.exitPointerLock();
        }
      }
    },
  });

  worldMapModal = createWorldMapModal({
    container: hudRoot,
    sectors: crisisSectors.sectors,
    onDeploySector: (sid) => enterCrisisSector(sid),
    getMapCanvas: () => gtaRadar.getMapCanvas(),
    getMapBounds: () => gtaRadar.getMapBounds(),
    getActiveRoute: () => gtaRadar.getActiveRoute(),
    onSetWaypoint: (wx, wz, label) => {
      gtaRadar.setWaypoint(wx, wz, label);
    },
    onClearWaypoint: () => {
      gtaRadar.clearWaypoint();
    },
    onDriveHere: (pt) => {
      if (!pt) return;
      enterDrivingMode({ x: pt.x, z: pt.z });
      if (minimalChrome && pt.label) {
        minimalChrome.showArrivalCard({
          title: pt.label,
          eyebrow: "GPS 驾驶起点",
        });
      }
    },
    onFlyHere: (pt) => {
      if (!pt) return;
      if (isOnFoot()) exitCharacterMode("orbit");
      if (isDriving()) exitDrivingMode("orbit");
      else if (camCtrl.getMode() !== "orbit") camCtrl.setMode("orbit");
      const wy = terrain.sample(pt.x, pt.z) + 0.44;
      const h = Number.isFinite(pt.heightM) ? pt.heightM : 85;
      const dist = Math.max(220, h * 1.45);
      camCtrl.flyTo([pt.x, wy + h * 0.45, pt.z], [dist * 0.65, dist * 0.55, dist * 0.72], 1.25);
    },
    onInspectBuilding: (item) => {
      if (!item) return;
      if (item.heroRec) showBuildingRecord(item.heroRec);
      else {
        const idx = item.idx ?? item.bldgSlot;
        if (Number.isFinite(idx)) showBuildingInspector(idx);
      }
    },
    onToggleLegacyGta: (on) => {
      legacyGtaEnabled = Boolean(on);
      if (legacyGtaEnabled && typeof ensureLegacyWorldHydrated === "function") ensureLegacyWorldHydrated();
      if (gtaHud && typeof gtaHud.setCrisisMode === "function") gtaHud.setCrisisMode(!legacyGtaEnabled);
      if (minimalChrome && typeof minimalChrome.setLegacyGtaVisible === "function") {
        minimalChrome.setLegacyGtaVisible(legacyGtaEnabled);
      }
      syncCrisisWorldIsolation();
    },
    onOpenChange: (open) => {
      if (open) {
        isPrimaryFireHeld = false;
        closeInspector();
        if (radialWheel) radialWheel.close();
        if (playerCharacter && typeof playerCharacter.exitPointerLock === "function") {
          playerCharacter.exitPointerLock();
        }
      }
    },
  });
  worldMapModal.setSearchData({
    heroCatalog: heroRecords,
    bldgIndex,
    bldgMeta,
  });

  studioDrawer = createStudioDrawer({
    container: hudRoot,
    initialHour: currentHour,
    initialWeather: currentWeather,
    initialQuality: currentQuality,
    initialMode: "orbit",
    initialSyncMode: framePacer.getSyncMode(),
    initialFpsLocked: framePacer.isLocked(),
    initialDetailsOn: detailsOn,
    initialTrafficOn: trafficOn,
    onCameraModeChange: (targetMode) => {
      if (targetMode === "drive") {
        enterDrivingMode();
      } else if (isOnFoot()) {
        exitCharacterMode(targetMode);
      } else if (isDriving()) {
        exitDrivingMode(targetMode);
      } else {
        camCtrl.setMode(targetMode);
      }
    },
    onTimeChange: (h) => setHour(h, true),
    onWeatherChange: (w) => setWeather(w, true),
    onQualityChange: (q) => setQuality(q),
    onSyncModeChange: (mode) => setSyncMode(mode),
    onFpsLockToggle: (locked) => setLocked60(locked),
    onOpenSearch: () => {
      studioDrawer.close();
      ensureBuildingMetaLoaded();
      worldMapModal.open(true);
    },
    onToggleRuler: () => setRuler(!rulerActive),
    onOpenExport: () => {
      if (exportStatus) exportStatus.textContent = "";
      if (exportModal) exportModal.classList.remove("hidden");
    },
    onDetailsToggle: (on) => {
      detailsOn = Boolean(on);
      if (rooftopSystem) rooftopSystem.group.visible = detailsOn;
      if (streetSystem) streetSystem.group.visible = detailsOn;
      sky.invalidateShadows();
      updateShadowCulling();
    },
    onTrafficToggle: (on) => {
      trafficOn = Boolean(on);
      if (natureSystem) natureSystem.setTrafficVisible(trafficOn);
      if (pedSystem) pedSystem.setVisible(trafficOn);
      sky.invalidateShadows();
    },
    onResetDestroyed: () => {
      worldPhysics.resetAllDestroyed();
      ManhattanGameAPI.restoreAll();
      sky.invalidateShadows();
    },
    onRadioToggle: () => {
      handleToggleRadio();
    },
    onImportFlowMusic: (file) => {
      handleImportFlowMusic(file);
    },
    onToggleLegacyGta: (on) => {
      legacyGtaEnabled = Boolean(on);
      if (legacyGtaEnabled && typeof ensureLegacyWorldHydrated === "function") ensureLegacyWorldHydrated();
      if (gtaHud && typeof gtaHud.setCrisisMode === "function") gtaHud.setCrisisMode(!legacyGtaEnabled);
      if (minimalChrome && typeof minimalChrome.setLegacyGtaVisible === "function") {
        minimalChrome.setLegacyGtaVisible(legacyGtaEnabled);
      }
      syncCrisisWorldIsolation();
    },
    onOpenChange: (open) => {
      if (open) {
        isPrimaryFireHeld = false;
        closeInspector();
        if (playerCharacter && typeof playerCharacter.exitPointerLock === "function") {
          playerCharacter.exitPointerLock();
        }
      }
      if (minimalChrome) minimalChrome.setStudioOpen(open);
    },
  });
  studioDrawer.setCityStats(lastCityStatsText);
  syncRadioUiState();

  camCtrl.onModeChange((m) => {
    syncAllUiMode(m);
    if (m === "taxi" && rulerActive) setRuler(false);
  });

  const btnNextTaxi = document.getElementById("btn-next-taxi");
  if (btnNextTaxi) btnNextTaxi.onclick = () => camCtrl.nextTaxi();
  const btnExitTaxi = document.getElementById("btn-exit-taxi");
  if (btnExitTaxi) btnExitTaxi.onclick = () => camCtrl.setMode("orbit");
  const btnClearRuler = document.getElementById("btn-clear-ruler");
  if (btnClearRuler) btnClearRuler.onclick = clearRuler;
  const btnExitRuler = document.getElementById("btn-exit-ruler");
  if (btnExitRuler) btnExitRuler.onclick = () => setRuler(false);

  // Build presets list for debug/automation backward compatibility
  const presets = [...(manifest.presets || [])];
  for (const req of REQUIRED_NEW_PRESETS) {
    const exists = presets.some((p) => {
      const label = `${p.id || ""} ${p.nameZh || ""} ${p.nameEn || ""}`.toLowerCase();
      return req.matchTokens.some((tok) => label.includes(tok));
    });
    if (!exists) {
      const lp = latLonToLocal(req.lat, req.lon);
      const baseY = terrain.sample(lp.x, lp.z) + 0.44;
      presets.push({
        id: req.id,
        nameZh: req.nameZh,
        nameEn: req.nameEn,
        lat: req.lat,
        lon: req.lon,
        camOffset: req.camOffset,
        lookAtElev: req.lookAtElev,
        target: [Math.round(lp.x), Math.round(baseY + req.lookAtElev), Math.round(lp.z)],
      });
    }
  }

  // GLB Export Modal (triggered from Studio Drawer)
  const btnCloseExport = document.getElementById("btn-close-export");
  if (btnCloseExport) btnCloseExport.onclick = () => exportModal.classList.add("hidden");

  document.querySelectorAll(".export-opt").forEach((btn) => {
    btn.onclick = async () => {
      try {
        exportStatus.textContent = "正在加载 GLB 导出模块...";
        const { exportManhattanGLB } = await import("./tools/glbExporter.js");
        await exportManhattanGLB({
          scope: btn.dataset.scope,
          cityRoot,
          buildingChunkMeshes,
          heroGroup: heroSystem.group,
          bridgesGroup: bridgeSystem.group,
          landMesh,
          sidewalksMesh,
          parksMesh,
          roadsMesh,
          mediansMesh,
          plazasMesh,
          focusCenter: camCtrl.orbit.target,
          onStatus: (s) => (exportStatus.textContent = s),
        });
      } catch (err) {
        exportStatus.textContent = `导出失败：${err.message}`;
      }
    };
  });

  // Centralized GTA-5 Hotkeys:
  // Tab (radialWheel), M (worldMapModal), F2 (studioDrawer), P (GTA Smartphone),
  // G (enter Protagonist Mode / detonate C4 on foot), V (toggle Drive), F (carjack / enter-exit vehicle),
  // 1-6 (weapons on foot), R (reload on foot / radio while driving), B (aerial voxel demolition), Esc (layered close)
  window.addEventListener("keydown", (e) => {
    restoreWindowFocusIfNeeded();
    const activeEl = document.activeElement;
    const typingInField =
      activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.tagName === "SELECT");

    if (typingInField) {
      if (e.key === "Escape") {
        if (worldMapModal.isOpen()) worldMapModal.close();
        activeEl.blur?.();
      }
      return;
    }

    if (e.key === "Tab") {
      if (camCtrl.getMode() === "tactical" && !isDriving() && !isOnFoot() && !worldMapModal.isOpen()) {
        e.preventDefault();
        camCtrl.toggleTacticalAtlas();
        updateTacticalRevealChunks();
        return;
      }
      if (worldMapModal.isOpen()) worldMapModal.close();
      if (gtaSmartphone && gtaSmartphone.isOpen()) gtaSmartphone.close();
      radialWheel.handleKeyDown(e);
      return;
    }

    if ((e.key === "t" || e.key === "T") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (isDriving() && crisisVehicleMode) {
        exitCrisisVehicle();
        exitMobileSquadPossession();
        return;
      }
      if (possessedMobileSquadIdx >= 0) {
        exitMobileSquadPossession();
        return;
      }
      const s = crisisSectors.getSector(crisisSectors.getActiveSectorId());
      if (isOnFoot()) exitCharacterMode("tactical");
      else if (isDriving()) exitDrivingMode("tactical");
      camCtrl.setTacticalPose(s.x, s.z, { yaw: s.yaw, pitch: s.pitch, span: s.span });
      syncAllUiMode("tactical");
      return;
    }

    // Crisis Vehicle Driving Hotkey ([F] exit back to FPS soldier)
    if (isDriving() && crisisVehicleMode && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!e.repeat && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        exitCrisisVehicle();
        return;
      }
    }

    // Possessed Crisis Mobile Squad Operator Hotkeys (FPS/TPS)
    if (isOnFoot() && possessedMobileSquadIdx >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!e.repeat && (e.key === "F1" || e.key === "F2" || e.key === "F3")) {
        e.preventDefault();
        enterMobileSquadPossession(e.key === "F1" ? 0 : e.key === "F2" ? 1 : 2, playerCharacter.getViewMode());
        return;
      }
      if (!e.repeat && (e.key === "v" || e.key === "V")) {
        e.preventDefault();
        playerCharacter.toggleViewMode();
        return;
      }
      if (!e.repeat && (e.key === "q" || e.key === "Q")) {
        e.preventDefault();
        const st = playerCharacter.getState();
        fogOfWar?.transmitRadioSpot(st.x, st.z, st.camYaw ?? st.yaw ?? 0, zombieHorde);
        return;
      }
      if (!e.repeat && (e.key === "j" || e.key === "J")) {
        e.preventDefault();
        const st = playerCharacter.getState();
        fogOfWar?.deploySmokeFlare(st.x, st.z);
        return;
      }
      if (!e.repeat && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        toggleFlashlight();
        return;
      }
      if (!e.repeat && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        const boarded = boardNearestAirdropVehicle();
        if (boarded && boarded.ok) return;
        const st = playerCharacter.getState();
        const yaw = st.camYaw ?? st.yaw ?? 0;
        tacticalUnits.deployBarricade(st.x + Math.sin(yaw) * 3.8, st.z + Math.cos(yaw) * 3.8, yaw);
        return;
      }
      if (!e.repeat && (e.key === "g" || e.key === "G")) {
        e.preventDefault();
        const st = playerCharacter.getState();
        const yaw = st.camYaw ?? st.yaw ?? 0;
        tacticalUnits.plantMine(st.x + Math.sin(yaw) * 2.4, st.z + Math.cos(yaw) * 2.4);
        return;
      }
      if (!e.repeat && (e.key === "e" || e.key === "E")) {
        e.preventDefault();
        const st = playerCharacter.getState();
        const subPrompt = subwayDungeon?.getEntrancePrompt(st.x, st.z, st.y);
        if (subPrompt) {
          if (subPrompt.action === "enter") {
            enterSubwayDungeon();
            return;
          }
          if (subPrompt.action === "exit") {
            playerCharacter.enterMode(subPrompt.targetX, subPrompt.targetZ, 0, subPrompt.targetY);
            fogOfWar?.sendRadioMessage("前线步兵 01", "已从地下地铁站返回苏豪街面！");
            return;
          }
          if (subPrompt.action === "crate" && subwayDungeon.lootCrate(subPrompt.crateId)) {
            playerCharacter.healFull?.();
            gtaWeapons?.refillAllAmmo?.();
            fogOfWar?.addSP?.(25);
            fogOfWar?.sendRadioMessage("前线步兵 01", "已搜刮地铁补给箱！生命与弹药已回满，+25 SP。");
            return;
          }
        }
        const nearDrop = airdropSystem?.findNearestInteractiveDrop(st.x, st.z, 6.0);
        if (nearDrop && nearDrop.type === "supply_crate") {
          airdropSystem.claimDrop(nearDrop.id);
          playerCharacter.healFull?.();
          gtaWeapons?.refillAllAmmo?.();
          fogOfWar?.sendRadioMessage("前线步兵 01", "已拾取运-20 空投补给箱！生命与弹药已回满。");
          return;
        }
        tacticalUnits.interactObjective(st.x, st.z);
        return;
      }
    }

    if (camCtrl.getMode() === "tactical" && !isDriving() && !isOnFoot() && !worldMapModal.isOpen()) {
      if (!e.repeat && e.code >= "Digit1" && e.code <= "Digit7") {
        const idx = Number(e.code.charCodeAt(5) - 49);
        tacticalUnits.selectSquad(idx, e.shiftKey);
        e.preventDefault();
        return;
      }
      if (!e.repeat && (e.key === "F1" || e.key === "F2" || e.key === "F3")) {
        e.preventDefault();
        enterMobileSquadPossession(e.key === "F1" ? 0 : e.key === "F2" ? 1 : 2, "fps");
        return;
      }
      if (!e.repeat && e.code === "Digit0") {
        tacticalUnits.selectSquad(-1, false);
        e.preventDefault();
        return;
      }
      if (!e.repeat && e.code === "Space") {
        e.preventDefault();
        setTacticalPaused(!tacticalPaused);
        return;
      }
      if (!e.repeat && (e.key === "h" || e.key === "H")) {
        e.preventDefault();
        tacticalUnits.holdSelectedSquads();
        return;
      }
      if (!e.repeat && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        resetCurrentCrisisSector();
        return;
      }
      if (!e.repeat && (e.key === "v" || e.key === "V") && !legacyGtaEnabled) {
        e.preventDefault();
        tacticalUnits.selectSquad(0, false);
        return;
      }
      if (!e.repeat && (e.key === "u" || e.key === "U")) {
        e.preventDefault();
        assignEscortToSelectedMobile();
        return;
      }
      if (!e.repeat && (e.key === "g" || e.key === "G")) {
        e.preventDefault();
        setTacticalOrder("mine");
        return;
      }
      if (!e.repeat && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        setTacticalOrder("artillery");
        return;
      }
      if (!e.repeat && (e.key === "x" || e.key === "X")) {
        e.preventDefault();
        tacticalOrderMode = "";
        setDemolitionMode(!demolitionMode);
        if (tacticalHud) tacticalHud.setActiveOrder("", demolitionMode);
        return;
      }
      if (!e.repeat && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        setTacticalOrder("barricade");
        return;
      }
      if (!e.repeat && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        setTacticalOrder("clear");
        return;
      }
      if (!e.repeat && (e.key === "r" || e.key === "R")) {
        e.preventDefault();
        const tf = camCtrl.getTacticalFocus();
        tacticalUnits.summonChopperSupport(tf.x, tf.z);
        return;
      }
      if (!e.repeat && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        if (zombieHorde) zombieHorde.spawnNextWave();
        return;
      }
      if (!e.repeat && e.key === "F10") {
        e.preventDefault();
        document.body.classList.toggle("ui-hidden");
        return;
      }
    }

    if (radialWheel.isOpen() && radialWheel.handleKeyDown(e)) {
      return;
    }

    if (e.key === "F2" && !e.repeat) {
      e.preventDefault();
      if (worldMapModal.isOpen()) worldMapModal.close();
      if (gtaSmartphone && gtaSmartphone.isOpen()) gtaSmartphone.close();
      studioDrawer.toggle();
      return;
    }

    // P / ArrowUp / U only open GTA Smartphone / Shop when Legacy GTA Sandbox is enabled!
    if (
      legacyGtaEnabled &&
      ((e.key === "p" || e.key === "P") || (e.key === "ArrowUp" && !isDriving() && !isOnFoot())) &&
      !e.repeat &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      if (gtaSmartphone) gtaSmartphone.toggle();
      return;
    }

    if (legacyGtaEnabled && (e.key === "u" || e.key === "U") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (gtaSmartphone && typeof gtaSmartphone.toggleShop === "function") {
        gtaSmartphone.toggleShop();
      } else if (gtaSmartphone) {
        gtaSmartphone.toggle();
      }
      return;
    }

    // K triggers instant Quick Ammo Refill ONLY outside tactical mode
    if (camCtrl.getMode() !== "tactical" && (e.key === "k" || e.key === "K") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      drivingAudio.initOnGesture();
      if (gtaGameplay && typeof gtaGameplay.quickRefillAmmo === "function") {
        gtaGameplay.quickRefillAmmo();
      }
      return;
    }

    if ((e.key === "m" || e.key === "M") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (radialWheel.isOpen()) radialWheel.close();
      if (studioDrawer.isOpen()) studioDrawer.close();
      if (gtaSmartphone && gtaSmartphone.isOpen()) gtaSmartphone.close();
      worldMapModal.toggle();
      return;
    }

    // F: Real GTA-5 Enter/Exit Vehicle & Carjacking!
    if ((e.key === "f" || e.key === "F") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (isDriving()) {
        e.preventDefault();
        enterCharacterMode();
        return;
      }
      if (isOnFoot()) {
        e.preventDefault();
        hijackNearestCar();
        return;
      }
    }

    // G: Enter Protagonist Mode when Aerial/Driving; Detonate C4 (or exit if idle) when On Foot!
    if ((e.key === "g" || e.key === "G") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (isOnFoot()) {
        const ws = gtaWeapons ? gtaWeapons.getWeaponState() : null;
        if (ws && (ws.plantedC4Count > 0 || ws.id === "c4")) {
          ManhattanGameAPI.detonateC4();
        } else if (simElapsed - lastC4DetonateTime > 1.5) {
          exitCharacterMode("orbit");
        }
      } else {
        if (radialWheel.isOpen()) radialWheel.close();
        if (worldMapModal.isOpen()) worldMapModal.close();
        enterCharacterMode();
      }
      return;
    }

    // On-Foot Weapon Hotkeys (`1..6` switch weapons, `R` reloads)
    if (isOnFoot() && !e.ctrlKey && !e.metaKey && !e.altKey && !(gtaSmartphone && gtaSmartphone.isOpen())) {
      if (!e.repeat && e.code >= "Digit1" && e.code <= "Digit6") {
        const idx = Number(e.code.charCodeAt(5) - 49);
        if (idx >= 0 && idx <= 5) {
          e.preventDefault();
          ManhattanGameAPI.selectWeapon(idx);
          return;
        }
      }
      if ((e.key === "r" || e.key === "R") && !e.repeat) {
        e.preventDefault();
        if (gtaWeapons) gtaWeapons.reload();
        return;
      }
    }

    if ((e.key === "b" || e.key === "B") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (radialWheel.isOpen()) radialWheel.close();
      if (worldMapModal.isOpen()) worldMapModal.close();
      if (isOnFoot() && !demolitionMode) exitCharacterMode("orbit");
      if (isDriving() && !demolitionMode) exitDrivingMode("orbit");
      setDemolitionMode(!demolitionMode);
      return;
    }

    if ((e.key === "v" || e.key === "V") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (radialWheel.isOpen()) radialWheel.close();
      if (worldMapModal.isOpen()) worldMapModal.close();
      if (demolitionMode) setDemolitionMode(false);
      if (isDriving()) exitDrivingMode();
      else enterDrivingMode();
      return;
    }

    // R toggles NYC Cruise Stereo Radio in Driving Mode (Shift+R / Backspace resets car to road)
    if ((e.key === "r" || e.key === "R") && !e.repeat && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && isDriving()) {
      e.preventDefault();
      handleToggleRadio();
      return;
    }

    // ] skips to the next Car Radio track while driving
    if ((e.key === "]" || e.code === "BracketRight") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && isDriving()) {
      e.preventDefault();
      handleNextRadioTrack();
      return;
    }

    // H honks the NYC car horn in Driving Mode; toggles ui-hidden outside Driving/On-Foot Mode!
    if ((e.key === "h" || e.key === "H") && !e.repeat && !isDriving()) {
      document.body.classList.toggle("ui-hidden");
      return;
    }

    if ((e.key === "n" || e.key === "N") && !e.repeat && !isDriving() && !isOnFoot() && camCtrl.getMode() === "taxi") {
      camCtrl.nextTaxi();
      return;
    }

    if (e.key === "Escape") {
      if (gtaSmartphone && gtaSmartphone.isOpen()) {
        gtaSmartphone.close();
        return;
      }
      if (radialWheel.isOpen()) {
        radialWheel.close();
        return;
      }
      if (worldMapModal.isOpen()) {
        worldMapModal.close();
        return;
      }
      if (studioDrawer.isOpen()) {
        studioDrawer.close();
        return;
      }
      if (exportModal && !exportModal.classList.contains("hidden")) {
        exportModal.classList.add("hidden");
        return;
      }
      if (inspPanel && !inspPanel.classList.contains("hidden")) {
        closeInspector();
        return;
      }
      if (rulerActive) {
        setRuler(false);
        return;
      }
      if (tacticalOrderMode) {
        setTacticalOrder("");
        return;
      }
      if (demolitionMode) {
        setDemolitionMode(false);
        if (tacticalHud) tacticalHud.setActiveOrder("", false);
        return;
      }
      if (isOnFoot() && possessedMobileSquadIdx >= 0) {
        exitMobileSquadPossession();
        return;
      }
      if (isOnFoot()) {
        exitCharacterMode("orbit");
        return;
      }
      if (isDriving()) {
        exitDrivingMode();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === "Tab") {
      radialWheel.handleKeyUp(e);
    }
  });

  // Safe multi-core KHR_parallel_shader_compile helpers (immune to Three.js r172 undefined-program bug)
  function kickCompileObject(targetObject, targetScene = null) {
    if (!targetObject) return;
    const prevRt = renderer.getRenderTarget();
    const hdrRt = currentQuality !== "perf" ? postProcess?.composer?.renderTarget1 || null : null;
    try {
      if (hdrRt) renderer.setRenderTarget(hdrRt);
      renderer.compile(targetObject, camera, targetScene || undefined);
    } catch (err) {
      console.warn("[ParallelPSO] kick skipped:", err);
    } finally {
      renderer.setRenderTarget(prevRt);
    }
  }

  async function pollProgramsReadyAsync(maxPollMs = 24000, onProgress = null) {
    const pollStart = performance.now();
    while (performance.now() - pollStart < maxPollMs) {
      const progs = renderer.info.programs || [];
      let pending = 0;
      for (let i = 0; i < progs.length; i++) {
        const pr = progs[i];
        if (pr && typeof pr.isReady === "function" && !pr.isReady()) {
          pending++;
        }
      }
      if (pending === 0) break;
      if (typeof onProgress === "function") {
        onProgress(progs.length - pending, progs.length);
      }
      await new Promise((r) => setTimeout(r, 16));
    }
  }

  async function compileObjectParallelAsync(
    targetObject,
    targetScene = null,
    onProgress = null,
    visibleOnly = false
  ) {
    if (!targetObject) return;
    if (visibleOnly) {
      const prevRt = renderer.getRenderTarget();
      const hdrRt = currentQuality !== "perf" ? postProcess?.composer?.renderTarget1 || null : null;
      const seenMats = new Set();
      try {
        if (hdrRt) renderer.setRenderTarget(hdrRt);
        targetObject.traverseVisible((obj) => {
          if (!(obj.isMesh || obj.isPoints || obj.isLine || obj.isSprite) || !obj.material) return;
          if (obj.isInstancedMesh && obj.count === 0) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          let needCompile = false;
          for (let i = 0; i < mats.length; i++) {
            const m = mats[i];
            if (m && !seenMats.has(m)) {
              seenMats.add(m);
              needCompile = true;
            }
          }
          if (needCompile) {
            renderer.compile(obj, camera, targetScene || scene);
          }
        });
      } catch (err) {
        console.warn("[ParallelPSO] visible compile skipped:", err);
      } finally {
        renderer.setRenderTarget(prevRt);
      }
    } else {
      kickCompileObject(targetObject, targetScene);
    }
    await pollProgramsReadyAsync(24000, onProgress);
  }

  // ---------- 12. Initial 16:45 Golden Skyline Framing, Boot GPU PSO Pre-Warm & Live Boot ----------
  camCtrl.orbit.target.set(OPENING_CAM_TARGET[0], OPENING_CAM_TARGET[1], OPENING_CAM_TARGET[2]);
  camera.position.set(OPENING_CAM_POS[0], OPENING_CAM_POS[1], OPENING_CAM_POS[2]);
  camCtrl.orbit.update();
  sky.keepCentered(camera.position);
  cloudSystem.keepCentered(camera.position);
  setHour(currentHour, true);
  updateShadowCulling();

  // Stage-1 readiness: await building destruction index so Demolition Mode (`B` / `爆破`) has all 44,537
  // buildings indexed the exact millisecond the loading overlay disappears (zero early-click race!).
  setProgress(94, "正在同步建筑破坏与爆破索引...");
  const _destructT0 = performance.now();
  await destructDataPromise;
  bootMetrics.destructIdxMs = Math.round(performance.now() - _destructT0);

  // Stage-1 Phase 19 Crisis Command Opening Pose:
  // Serious 《纽约丧尸危机》 mode + Midtown Metro Hospital 56° Tactical View + Task Force deployed!
  if (gtaHud && typeof gtaHud.setCrisisMode === "function") gtaHud.setCrisisMode(true);
  if (minimalChrome && typeof minimalChrome.setLegacyGtaVisible === "function") {
    minimalChrome.setLegacyGtaVisible(false);
  }
  enterCrisisSector("midtown_hospital");
  updateTacticalRevealChunks();

  // Lean multi-core parallel WebGL2 PSO pre-warm (visible opening materials ONLY -> avoids flooding FXC queue!)
  // Hidden street-level/destruction shaders (v17-dmg w/ USE_SHADOWMAP, roadMarkings, medians, VFX) compile
  // asynchronously in Chrome background FXC threads during Wave B streaming with 0 FPS drop!
  const _psoWarmT0 = performance.now();
  try {
    setProgress(95, "正在多核并行编译 WebGL2 渲染管线...");
    await nextFrameFast();
    const warmupEnvState = applySkyState(0);
    heroSystem.update(0, sky.getNightFactor());
    if (tunnelsSystem && typeof tunnelsSystem.update === "function") {
      tunnelsSystem.update(sky.getNightFactor(), 0);
    }

    await compileObjectParallelAsync(
      scene,
      scene,
      (done, total) => {
        const pct = Math.min(99, 95 + Math.round((done / Math.max(1, total)) * 4));
        setProgress(pct, `正在多核并行编译渲染管线 (${done}/${total})...`);
      },
      true
    );

    postProcess.render(0, warmupEnvState);
    if (pedSystem) pedSystem.update(0, simElapsed, 0, camera.position);
    tunnelsWarmDone = true;
    pedWarmDone = true;
    updateShadowCulling();
    renderer.info.reset();
  } catch (warmErr) {
    console.warn("Boot GPU PSO pre-warm skipped:", warmErr);
  }
  bootMetrics.psoWarmupMs = Math.round(performance.now() - _psoWarmT0);

  // Activate smart motion-gated shadows right AFTER boot PSO warmup finishes!
  sky.enableSmartShadowGating(renderer, true);
  forceShadowNow = true;

  function countMeshesInGroup(grp, visibleOnly = false) {
    if (!grp) return 0;
    if (visibleOnly && !grp.visible) return 0;
    let c = 0;
    const walk = (node) => {
      if (visibleOnly && !node.visible) return;
      if (node.isMesh) c++;
      const ch = node.children;
      for (let i = 0; i < ch.length; i++) walk(ch[i]);
    };
    walk(grp);
    return c;
  }

  function getNatureTreeLodStats() {
    const dbg = natureSystem?._getSimDebug ? natureSystem._getSimDebug() : null;
    const tiles = dbg?.treeTileEntries;
    if (!Array.isArray(tiles)) {
      return { tilesTotal: 0, nearVisible: 0, farVisible: 0, culled: 0, doubleDrawn: 0 };
    }
    let nearVisible = 0;
    let farVisible = 0;
    let culled = 0;
    let doubleDrawn = 0;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const nv = Boolean(t.nearMesh?.visible);
      const fv = Boolean(t.farMesh?.visible);
      if (nv && fv) doubleDrawn++;
      else if (nv) nearVisible++;
      else if (fv) farVisible++;
      else culled++;
    }
    return { tilesTotal: tiles.length, nearVisible, farVisible, culled, doubleDrawn };
  }

  window.__NYC_BOOT_MS__ = Math.round(performance.now() - bootT0);
  window.__NYC_STREAM_STATE__ = {
    coreChunks: coreChunks.length,
    loadedChunks,
    totalChunks,
    livingReady: false,
    done: false,
  };
  function getMemoryStats() {
    const pm = postProcess?.getMetrics?.() || {};
    const ri = renderer?.info?.memory || {};
    let releasedCpuChunks = 0;
    for (const entry of loadedChunkMap.values()) {
      if (entry.cpuReleased) releasedCpuChunks++;
    }
    return {
      jsHeapMB:
        typeof performance !== "undefined" &&
        performance.memory &&
        Number.isFinite(performance.memory.usedJSHeapSize)
          ? +(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)
          : null,
      geometries: ri.geometries || 0,
      textures: ri.textures || 0,
      residentChunks: loadedChunkMap.size,
      totalChunks,
      releasedCpuChunks,
      releasedCpuMB: +(getReleasedCpuBytes() / (1024 * 1024)).toFixed(2),
      scheduledCpuReleaseMB: +(getScheduledCpuReleaseBytes() / (1024 * 1024)).toFixed(2),
      heavyFbosAllocated: Boolean(pm.heavyFbosAllocated),
      legacyHydrated,
      fastCrispMode: Boolean(pm.fastCrispMode),
      trafficSkipped: Boolean(natureSystem && natureSystem.skipTraffic),
      nyc3Loaded: getNyc3LoadedCount(),
      bldgMetaLazyLoaded: Boolean(bldgMeta),
    };
  }

  window.__NYC_DEBUG__ = {
    getMemoryStats,
    get sidewalksVerts() {
      return sidewalksMesh?.geometry?.getAttribute("position")?.count || 0;
    },
    get sidewalksMesh() {
      return sidewalksMesh;
    },
    get roadMarkingsVerts() {
      return roadMarkingsMesh?.geometry?.getAttribute("position")?.count || 0;
    },
    get roadMarkingsMesh() {
      return roadMarkingsMesh;
    },
    get streetPropCount() {
      return streetSystem?.count || liveStreetPropCount;
    },
    get streetPropKindTotals() {
      const dbg = streetSystem?._getDebug ? streetSystem._getDebug() : null;
      return dbg?.kindTotals ? Array.from(dbg.kindTotals) : [];
    },
    get rooftopPropCount() {
      return rooftopSystem?.count || liveRooftopPropCount;
    },
    get pedCount() {
      return pedSystem?.count || livePedCount;
    },
    get vehicleCount() {
      return natureSystem?.vehicleCount || 0;
    },
    get drawCalls() {
      return renderer.info.render.calls;
    },
    get triangles() {
      return renderer.info.render.triangles;
    },
    get heroGroupCount() {
      return heroSystem.group.children.length;
    },
    get heroMeshCount() {
      return heroMeshCount;
    },
    get heroCatalogCount() {
      return heroRecords.length;
    },
    get shadowCullGroupCount() {
      return shadowCullGroups.length;
    },
    get visibleBuildingChunks() {
      let c = 0;
      for (let i = 0; i < buildingChunkMeshes.length; i++) if (buildingChunkMeshes[i].visible) c++;
      return c;
    },
    get shadowBuildingChunks() {
      let c = 0;
      for (let i = 0; i < buildingChunkMeshes.length; i++) if (buildingChunkMeshes[i].castShadow) c++;
      return c;
    },
    get visibleStreetZoneMeshes() {
      let c = 0;
      for (let i = 0; i < streetZoneCullEntries.length; i++) if (streetZoneCullEntries[i].mesh.visible) c++;
      return c;
    },
    get totalStreetZoneMeshes() {
      return streetZoneCullEntries.length;
    },
    get logarithmicDepthBuffer() {
      return Boolean(renderer.capabilities.logarithmicDepthBuffer);
    },
    get cameraNearFar() {
      return [camera.near, camera.far];
    },
    get toneMapping() {
      return renderer.toneMapping;
    },
    get toneMappingExposure() {
      return renderer.toneMappingExposure;
    },
    get worldPhysicsStats() {
      return worldPhysics.getStats();
    },
    get outerBoroughsStats() {
      return outerBoroughs.getStats();
    },
    get moodPresets() {
      return MOOD_PRESETS;
    },
    listHeroGroups: () => {
      const out = [];
      for (let i = 0; i < heroSystem.group.children.length; i++) {
        const ch = heroSystem.group.children[i];
        let dc = 0;
        let tris = 0;
        ch.traverse((o) => {
          if (!o.isMesh) return;
          dc++;
          const g = o.geometry;
          if (g) {
            if (g.index) tris += g.index.count / 3;
            else {
              const pos = g.getAttribute("position");
              if (pos) tris += pos.count / 3;
            }
          }
        });
        const bc = ch.userData?.boundsCenter;
        out.push({
          name: ch.name || "",
          heroBin: ch.userData?.heroBin ?? 0,
          heroName: ch.userData?.heroName || "",
          boundsCenter: bc
            ? { x: bc.x, z: bc.z }
            : { x: ch.position.x, z: ch.position.z },
          boundsRadius:
            typeof ch.userData?.boundsRadius === "number" ? ch.userData.boundsRadius : 0,
          dc,
          tris: Math.round(tris),
        });
      }
      return out;
    },
    flyInstantTo: (targetX, targetY, targetZ, camX, camY, camZ) => {
      if (isOnFoot()) exitCharacterMode("orbit");
      if (isDriving()) exitDrivingMode("orbit");
      const lowAngleUpward = camY < targetY - 0.1;
      if (lowAngleUpward) {
        camCtrl.setMode("fly");
        syncAllUiMode("fly");
        camera.position.set(camX, camY, camZ);
        camCtrl.orbit.target.set(targetX, targetY, targetZ);
        camera.lookAt(targetX, targetY, targetZ);
        camera.updateMatrixWorld(true);
      } else {
        camCtrl.setMode("orbit");
        syncAllUiMode("orbit");
        camera.position.set(camX, camY, camZ);
        camCtrl.orbit.target.set(targetX, targetY, targetZ);
        const prevDamp = camCtrl.orbit.enableDamping;
        camCtrl.orbit.enableDamping = false;
        camCtrl.orbit.update();
        camCtrl.orbit.enableDamping = prevDamp;
        camera.lookAt(targetX, targetY, targetZ);
        camera.updateMatrixWorld(true);
      }
      sky.keepCentered(camera.position);
      cloudSystem.keepCentered(camera.position);
      sky.invalidateShadows();
      forceShadowNow = true;
      applySkyState();
      updateShadowCulling();
      if (natureSystem) natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
      return {
        cameraPos: [camera.position.x, camera.position.y, camera.position.z],
        targetPos: [camCtrl.orbit.target.x, camCtrl.orbit.target.y, camCtrl.orbit.target.z],
      };
    },
    get mode() {
      return isDriving() ? "drive" : isOnFoot() ? "character" : camCtrl.getMode();
    },
    get cameraPos() {
      return [camera.position.x, camera.position.y, camera.position.z];
    },
    get targetPos() {
      return [camCtrl.orbit.target.x, camCtrl.orbit.target.y, camCtrl.orbit.target.z];
    },
    get bootMs() {
      return window.__NYC_BOOT_MS__;
    },
    get streamState() {
      return window.__NYC_STREAM_STATE__;
    },
    get cityStatsText() {
      return lastCityStatsText;
    },
    framePacer,
    getFramePacerStats: () => framePacer.getStats(),
    getFrameTimeStats: () => framePacer.getFrameTimeStats(),
    setSyncMode,
    getSyncMode: () => framePacer.getSyncMode(),
    getTargetFps: () => framePacer.getTargetFps(),
    getTunnelStats: () =>
      tunnelsSystem && typeof tunnelsSystem.getStats === "function"
        ? tunnelsSystem.getStats()
        : null,
    sampleTunnelHeight: (x, z, currY) =>
      tunnelsSystem && typeof tunnelsSystem.sampleTunnelHeight === "function"
        ? tunnelsSystem.sampleTunnelHeight(x, z, currY)
        : null,
    getFixedStepStats: () =>
      playerVehicle && typeof playerVehicle.getFixedStepStats === "function"
        ? playerVehicle.getFixedStepStats()
        : null,
    getPostProcessMetrics: () =>
      typeof postProcess?.getMetrics === "function" ? postProcess.getMetrics() : null,
    getShadowStats: () =>
      typeof sky?.getShadowStats === "function" ? sky.getShadowStats() : null,
    getRadarPerfStats: () =>
      typeof gtaRadar?.getPerfStats === "function" ? gtaRadar.getPerfStats() : null,
    getPedStats: () =>
      pedSystem && typeof pedSystem.getStats === "function" ? pedSystem.getStats() : null,
    getAudioDebugState: () =>
      playerVehicle && typeof playerVehicle.getAudioDebugState === "function"
        ? playerVehicle.getAudioDebugState()
        : typeof drivingAudio?.getDebugState === "function"
          ? drivingAudio.getDebugState()
          : null,
    getRadioInfo: () =>
      typeof drivingAudio.getRadioState === "function"
        ? drivingAudio.getRadioState()
        : playerVehicle && typeof playerVehicle.getRadioInfo === "function"
          ? playerVehicle.getRadioInfo()
          : drivingAudio.getRadioInfo(),
    getRadioState: () =>
      typeof drivingAudio.getRadioState === "function"
        ? drivingAudio.getRadioState()
        : drivingAudio.getRadioInfo(),
    getBgmState: () =>
      typeof drivingAudio.getBgmState === "function" ? drivingAudio.getBgmState() : null,
    toggleRadio: () => handleToggleRadio(),
    nextRadioTrack: () => handleNextRadioTrack(),
    toggleBgm: () => handleToggleBgm(),
    addCustomRadioFiles: (files) => handleImportRadioFiles(files),
    loadCustomRadioFile: (file, title) =>
      playerVehicle
        ? playerVehicle.loadCustomRadioFile(file, title).then((r) => {
            syncRadioUiState();
            return r;
          })
        : drivingAudio.loadCustomRadioFile(file, title).then((r) => {
            syncRadioUiState();
            return r;
          }),
    getSystemDrawCalls: () => ({
      heroVisibleMeshes: countMeshesInGroup(heroSystem?.group, true),
      heroTotalMeshes: countMeshesInGroup(heroSystem?.group, false),
      heroLandmarksCount: heroSystem?.landmarks?.length || heroRecords.length,
      natureVisibleMeshes: countMeshesInGroup(natureSystem?.group, true),
      natureTotalMeshes: countMeshesInGroup(natureSystem?.group, false),
      parkTreeLod: getNatureTreeLodStats(),
      streetVisibleMeshes: countMeshesInGroup(streetSystem?.group, true),
      streetTotalMeshes: countMeshesInGroup(streetSystem?.group, false),
      pedVisibleMeshes: countMeshesInGroup(pedSystem?.group, true),
      pedTotalMeshes: countMeshesInGroup(pedSystem?.group, false),
      tunnelsVisibleMeshes: countMeshesInGroup(tunnelsSystem?.group, true),
      tunnelsTotalMeshes: countMeshesInGroup(tunnelsSystem?.group, false),
      rendererCalls: renderer.info.render.calls,
      rendererTriangles: renderer.info.render.triangles,
    }),
    getPhase9Metrics: () => ({
      quality: currentQuality,
      optimalMaxDpr: currentMaxDpr,
      appliedDpr: renderer.getPixelRatio(),
      postProcess: typeof postProcess?.getMetrics === "function" ? postProcess.getMetrics() : null,
      shadow: typeof sky?.getShadowStats === "function" ? sky.getShadowStats() : null,
      radar: typeof gtaRadar?.getPerfStats === "function" ? gtaRadar.getPerfStats() : null,
      pedestrians: pedSystem && typeof pedSystem.getStats === "function" ? pedSystem.getStats() : null,
      audio:
        playerVehicle && typeof playerVehicle.getAudioDebugState === "function"
          ? playerVehicle.getAudioDebugState()
          : drivingAudio.getDebugState(),
      framePacer: framePacer.getStats(),
      drawCalls: {
        heroVisibleMeshes: countMeshesInGroup(heroSystem?.group, true),
        heroTotalMeshes: countMeshesInGroup(heroSystem?.group, false),
        natureVisibleMeshes: countMeshesInGroup(natureSystem?.group, true),
        parkTreeLod: getNatureTreeLodStats(),
        streetVisibleMeshes: countMeshesInGroup(streetSystem?.group, true),
        streetTotalMeshes: countMeshesInGroup(streetSystem?.group, false),
        pedVisibleMeshes: countMeshesInGroup(pedSystem?.group, true),
        rendererCalls: renderer.info.render.calls,
        rendererTriangles: renderer.info.render.triangles,
      },
    }),
    setLocked60,
    playerVehicle,
    playerCharacter,
    gtaWeapons,
    gtaGameplay,
    gtaSmartphone,
    gtaHud,
    get pedestrianSystem() {
      return pedSystem;
    },
    get trafficSystem() {
      return natureSystem;
    },
    skySystem: sky,
    worldPhysics,
    buildingDestruction,
    ManhattanGameAPI,
    outerBoroughs,
    elevatedHighways,
    tunnelsSystem,
    gtaRadar,
    minimalChrome,
    radialWheel,
    worldMapModal,
    studioDrawer,
    drivingHud,
    drivingAudio,
    enterDrivingMode,
    exitDrivingMode,
    enterCharacterMode,
    exitCharacterMode,
    hijackNearestCar,
    isDriving: () => playerVehicle?.isActive() ?? false,
    isOnFoot: () => playerCharacter?.isActive() ?? false,
    sampleTerrain: (x, z) => terrain.sample(x, z),
    sampleSidewalk: (x, z) => terrain.sample(x, z) + 0.44,
    latLonToLocal,
    localToLatLon,
    setMode: (m) => {
      if (m === "drive") {
        enterDrivingMode();
        return;
      }
      if (m === "character" || m === "onfoot") {
        enterCharacterMode();
        return;
      }
      if (isOnFoot()) {
        exitCharacterMode(m);
      } else if (isDriving()) {
        exitDrivingMode(m);
      } else {
        camCtrl.setMode(m);
        updateShadowCulling();
      }
    },
    setHour: (h) => setHour(h, true),
    setWeather: (w) => setWeather(w, false),
    setQuality: (q) => setQuality(q),
    jumpToStreetView: (x, z, lookAtHeight = 85) => {
      if (isOnFoot()) exitCharacterMode("orbit");
      if (isDriving()) exitDrivingMode("orbit");
      camCtrl.jumpToStreetView(x, z, lookAtHeight);
      syncAllUiMode("street");
      sky.invalidateShadows();
      forceShadowNow = true;
      updateShadowCulling();
      if (natureSystem) natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
      const gy = terrain.sample(camera.position.x, camera.position.z);
      return {
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
        groundY: gy,
        sidewalkY: gy + 0.44,
      };
    },
    jumpToStreetLatLon: (lat, lon, lookAtHeight = 85) => {
      const p = latLonToLocal(lat, lon);
      return window.__NYC_DEBUG__.jumpToStreetView(p.x, p.z, lookAtHeight);
    },
    jumpToHeroStreet: (nameOrBin) => {
      let rec = null;
      if (typeof nameOrBin === "number") {
        rec = heroByBin.get(nameOrBin) || null;
      } else if (typeof nameOrBin === "string") {
        const key = nameOrBin.trim().toLowerCase();
        rec =
          heroByKey.get(key) ||
          heroRecords.find(
            (r) =>
              r.name.toLowerCase().includes(key) ||
              (r.nameZh && r.nameZh.toLowerCase().includes(key))
          ) ||
          null;
      }
      if (!rec) return null;
      return window.__NYC_DEBUG__.jumpToStreetView(rec.cx, rec.cz, rec.heightM);
    },
    placeStreetCamera: (
      lat,
      lon,
      lookLat,
      lookLon,
      eyeAboveSidewalk = 1.75,
      lookElevAboveSidewalk = 6.0
    ) => {
      if (isOnFoot()) exitCharacterMode("orbit");
      if (isDriving()) exitDrivingMode("orbit");
      const p = latLonToLocal(lat, lon);
      const t = latLonToLocal(lookLat, lookLon);
      const lookY = terrain.sample(t.x, t.z) + 0.44 + lookElevAboveSidewalk;
      camCtrl.setStreetPose(p.x, p.z, t.x, lookY, t.z, eyeAboveSidewalk);
      syncAllUiMode("street");
      sky.invalidateShadows();
      forceShadowNow = true;
      updateShadowCulling();
      if (natureSystem) natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
      const gy = terrain.sample(p.x, p.z);
      return {
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
        groundY: gy,
        sidewalkY: gy + 0.44,
      };
    },
    setCamera: (pos, target) => {
      if (isOnFoot()) exitCharacterMode("orbit");
      if (isDriving()) exitDrivingMode("orbit");
      camCtrl.setMode("orbit");
      syncAllUiMode("orbit");
      camera.position.set(pos[0], pos[1], pos[2]);
      camCtrl.orbit.target.set(target[0], target[1], target[2]);
      const prevDamp = camCtrl.orbit.enableDamping;
      camCtrl.orbit.enableDamping = false;
      camCtrl.orbit.update();
      camCtrl.orbit.enableDamping = prevDamp;
      camera.lookAt(target[0], target[1], target[2]);
      camera.updateMatrixWorld(true);
      sky.keepCentered(camera.position);
      cloudSystem.keepCentered(camera.position);
      sky.invalidateShadows();
      forceShadowNow = true;
      applySkyState();
      updateShadowCulling();
      if (natureSystem) natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
    },
    pickAtScreen: (ndcX, ndcY, includeRoads = false) => {
      pointer.set(ndcX, ndcY);
      raycaster.setFromCamera(pointer, camera);
      const sHit = raycastStaticBuildingsFiltered(raycaster.ray.origin, raycaster.ray.direction, 4000);
      if (sHit && sHit.hit && !includeRoads) {
        return {
          name: sHit.kind === "hero" ? "Hero_" + (sHit.bin || "") : "Building_" + (sHit.bin || ""),
          point: [sHit.point.x, sHit.point.y, sHit.point.z],
          dist: sHit.dist,
        };
      }
      let best =
        sHit && sHit.hit
          ? {
              name: sHit.kind === "hero" ? "Hero_" + (sHit.bin || "") : "Building_" + (sHit.bin || ""),
              point: [sHit.point.x, sHit.point.y, sHit.point.z],
              dist: sHit.dist,
            }
          : null;
      if (includeRoads) {
        const elevHit = raycastElevatedSafe(raycaster);
        if (elevHit && (!best || elevHit.distance < best.dist)) {
          best = {
            name: elevHit.object.name || elevHit.object.parent?.name || "Elevated_Road",
            point: [elevHit.point.x, elevHit.point.y, elevHit.point.z],
            dist: elevHit.distance,
          };
        }
      }
      const groundHit = raycastTerrainGround(raycaster.ray, 4500);
      if (groundHit && (!best || groundHit.dist < best.dist)) {
        best = {
          name: "Ground_Terrain",
          point: [groundHit.point.x, groundHit.point.y, groundHit.point.z],
          dist: groundHit.dist,
        };
      }
      return best;
    },
    getSystems: () => ({
      natureSystem,
      pedSystem,
      rooftopSystem,
      streetSystem,
      heroSystem,
      bridgeSystem,
      outerBoroughs,
      worldPhysics,
      buildingDestruction,
      elevatedHighways,
      tunnelsSystem,
      playerVehicle,
      playerCharacter,
      gtaWeapons,
      gtaGameplay,
      gtaSmartphone,
      gtaHud,
      gtaRadar,
      minimalChrome,
      radialWheel,
      worldMapModal,
      studioDrawer,
      drivingHud,
      drivingAudio,
      framePacer,
      sky,
      postProcess,
      sidewalksMesh,
      landMesh,
      parksMesh,
      roadsMesh,
      roadMarkingsMesh,
      mediansMesh,
      plazasMesh,
      oceanPlane,
      riverWaterMat,
    }),
    scene,
    camera,
    renderer,
    cityRoot,
    camCtrl,
    terrain,
    heroCatalog: heroRecords,
    presets,
    manifest,
  };
  window.__nycCity = {
    gtaGameplay,
    gtaWeapons,
    gtaHud,
    gtaSmartphone,
    drivingAudio,
    drivingHud,
    playerVehicle,
    playerCharacter,
    get pedestrianSystem() {
      return pedSystem;
    },
    get pedSystem() {
      return pedSystem;
    },
    get trafficSystem() {
      return natureSystem;
    },
    get natureSystem() {
      return natureSystem;
    },
    buildingDestruction,
    roadCraters,
    crisisSectors,
    cityWarSim,
    fogOfWar,
    subwayDungeon,
    l4dInfectedPool,
    airdropSystem,
    tacticalUnits,
    zombieHorde,
    tacticalHud,
    toggleFlashlight,
    requestAirdrop,
    boardNearestAirdropVehicle,
    exitCrisisVehicle,
    fireCrisisTankWeapon,
    enterSubwayDungeon,
    transmitRadioSpot: () => {
      const st = playerCharacter.getState();
      return fogOfWar?.transmitRadioSpot(st.x, st.z, st.camYaw ?? st.yaw ?? 0, zombieHorde);
    },
    deploySmokeFlare: () => {
      const st = playerCharacter.getState();
      return fogOfWar?.deploySmokeFlare(st.x, st.z);
    },
    getFlashlightState: () => ({
      on: flashlightOn,
      intensity: l4dFlashlight.intensity,
      visible: l4dFlashlight.visible,
    }),
    isCrisisVehicleMode: () => crisisVehicleMode,
    enterCrisisSector,
    enterMobileSquadPossession,
    exitMobileSquadPossession,
    getPossessedSquadIdx: () => possessedMobileSquadIdx,
    getObjectives: () => (tacticalUnits ? tacticalUnits.getObjectives() : null),
    triggerNextWave: () => (zombieHorde ? zombieHorde.spawnNextWave() : null),
    isTacticalPaused: () => tacticalPaused,
    setTacticalPaused,
    isInspectorOpen: () => Boolean(inspPanel && !inspPanel.classList.contains("hidden")),
    isSmartphoneOpen: () => Boolean(gtaSmartphone && gtaSmartphone.isOpen()),
    getCrisisIsolationState: () => ({
      trafficVisible: lastTrafficVisible,
      pedsVisible: lastPedsVisible,
      legacyGtaEnabled,
    }),
    getCombatStats: () => ({
      horde: zombieHorde ? zombieHorde.getStats() : null,
      units: tacticalUnits ? tacticalUnits.getCombatTelemetry() : null,
    }),
    openStrategicMap: () => {
      ensureBuildingMetaLoaded();
      if (worldMapModal) worldMapModal.open(false);
    },
    closeStrategicMap: () => worldMapModal && worldMapModal.close(),
    setTacticalMode: (on) => {
      if (on) {
        const s = crisisSectors.getSector(crisisSectors.getActiveSectorId());
        camCtrl.setTacticalPose(s.x, s.z, { yaw: s.yaw, pitch: s.pitch, span: s.span });
      } else {
        camCtrl.setMode("orbit");
      }
      updateTacticalRevealChunks();
      syncAllUiMode(camCtrl.getMode());
    },
    toggleTacticalAtlas: () => {
      const a = camCtrl.toggleTacticalAtlas();
      updateTacticalRevealChunks();
      return a;
    },
    fireTankArtilleryAt: (x, z, hitBldg = false) => tacticalUnits.fireTankArtillery(x, NaN, z, hitBldg),
    addRoadCrater: (x, z, r = 3.6) => roadCraters.addCrater(x, z, r),
    orderSelectedSquad: (x, z) => tacticalUnits.issueMoveOrder(x, z),
    selectSquad: (idx) => tacticalUnits.selectSquad(idx, false),
    getTacticalSummary: () => ({
      sectorId: crisisSectors.getActiveSectorId(),
      mode: camCtrl.getMode(),
      isAtlas: camCtrl.isTacticalAtlas(),
      revealChunksSwapped: swappedTacticalChunks.size,
      unitCount: tacticalUnits.getSquadStates().length,
      craterCount: roadCraters.getCraters().length,
      rubbleBlockers: buildingDestruction.getRoadBlockers?.().length || 0,
      outerBoroughDCs: outerBoroughs.getStats?.().drawCalls || 0,
      tacticalFocus: camCtrl.getTacticalFocus(),
    }),
    skySystem: sky,
    sky,
    worldPhysics,
    elevatedHighways,
    tunnelsSystem,
    gtaRadar,
    minimalChrome,
    ManhattanGameAPI,
    scene,
    camera,
    renderer,
    cityRoot,
    camCtrl,
    terrain,
    framePacer,
    postProcess,
    getPowerState: () => ({
      hidden: isTabHidden,
      focused: isWindowFocused,
      rafActive: rafId !== 0,
      ecoMode: Boolean(framePacer.isEcoMode?.()),
      ecoTargetFps: framePacer.getEcoTargetFps?.() || 0,
      autoShedCinematic: Boolean(postProcess.isAutoShedCinematic?.()),
      autoFastCrisp: Boolean(postProcess.isAutoFastCrisp?.()),
      fastCrispMode: Boolean(postProcess.getMetrics?.().fastCrispMode),
      autoBypassComposer: Boolean(postProcess.isAutoBypassComposer?.()),
      xrayChunkCount: swappedTacticalChunks.size,
      uStreetDetailScale: buildingMat?.userData?.uniforms?.uStreetDetailScale?.value ?? 1.0,
      isIntegratedGpu,
      gpuRenderer: gpuRendererStr,
      bgPausedCount,
      audioSuspended: Boolean(drivingAudio.getAudioMemoryStats?.().suspended),
    }),
    getBootMetrics: () => ({
      firstFrameMs: bootMetrics.firstFrameMs,
      coreReadyMs: bootMetrics.coreReadyMs,
      fullStreamMs: bootMetrics.fullStreamMs,
      baseLayersMs: bootMetrics.baseLayersMs,
      radarBakeMs: bootMetrics.radarBakeMs,
      destructIdxMs: bootMetrics.destructIdxMs,
      psoWarmupMs: bootMetrics.psoWarmupMs,
      releasedCpuBytes: getReleasedCpuBytes(),
      scheduledCpuReleaseBytes: getScheduledCpuReleaseBytes(),
      jsHeapMB:
        typeof performance !== "undefined" &&
        performance.memory &&
        Number.isFinite(performance.memory.usedJSHeapSize)
          ? +(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)
          : null,
    }),
    getMemoryStats,
    ensureLegacyWorldHydrated: () => ensureLegacyWorldHydrated(),
    updateBuildingChunkStreaming: (fx, fz, agl = 120) => updateBuildingChunkStreaming(fx, fz, agl, simElapsed, true),
    binaryLoaderStats: () => ({
      releasedCpuBytes: getReleasedCpuBytes(),
      scheduledCpuReleaseBytes: getScheduledCpuReleaseBytes(),
    }),
    setWeather: (w) => setWeather(w, false),
    setHour: (h) => setHour(h, true),
    setQuality: (q) => setQuality(q),
    setMode: (m) => window.__NYC_DEBUG__.setMode(m),
    enterDrivingMode,
    exitDrivingMode,
    enterCharacterMode,
    exitCharacterMode,
    flyInstantTo: (...args) => window.__NYC_DEBUG__.flyInstantTo(...args),
    getSystems: () => window.__NYC_DEBUG__.getSystems(),
    debug: window.__NYC_DEBUG__,
  };
  bootMetrics.coreReadyMs = Math.round(performance.now() - bootT0);
  window.__NYC_BOOT_MS__ = bootMetrics.coreReadyMs;
  window.__NYC_APP_BOOTED__ = true;

  setProgress(100, "曼哈顿核心区已就绪！");
  if (loadOverlay) {
    loadOverlay.classList.add("fade-out");
    setTimeout(() => loadOverlay.classList.add("hidden"), 450);
  }

  // ---------- 13. Stage-2 Lean Crisis Streaming + Lazy Legacy GTA World Hydration ----------
  const _nypdColScratch = {
    hit: false,
    pushX: 0,
    pushZ: 0,
    nx: 0,
    nz: 0,
    maxPen: 0,
    isBuildingWall: false,
    hitX: 0,
    hitZ: 0,
  };
  const _nypdColOut = { collided: false, x: 0, z: 0, nx: 0, nz: 0 };
  const resolveNypdBuildingCollision = (x, z, radius = 1.55, y = 0) => {
    if (!playerVehicle || typeof playerVehicle.resolveCharacterCollision !== "function") return null;
    const hit = playerVehicle.resolveCharacterCollision(x, z, y, radius, _nypdColScratch);
    if (!hit || !hit.hit) return null;
    _nypdColOut.collided = true;
    _nypdColOut.x = x + (hit.pushX || 0);
    _nypdColOut.z = z + (hit.pushZ || 0);
    _nypdColOut.nx = hit.nx || 0;
    _nypdColOut.nz = hit.nz || 0;
    return _nypdColOut;
  };

  async function mountTreesAndTraffic(skipTrafficFlag) {
    const { buildTreesAndTraffic } = await import("./world/treesAndTraffic.js");
    const sys = await buildTreesAndTraffic(
      "/data/trees.bin",
      terrain.sample,
      trafficGraphRaw || "/data/traffic_graph.json",
      {
        skipTraffic: skipTrafficFlag,
        sampleRoadHeight: elevatedHighways ? elevatedHighways.sampleRoadHeight : null,
        resolveBuildingCollision: resolveNypdBuildingCollision,
      }
    );
    await nextFrameFast();
    if (natureSystem && natureSystem.group) {
      cityRoot.remove(natureSystem.group);
    }
    natureSystem = sys;
    pursuitUnitsRef =
      typeof natureSystem._getSimDebug === "function"
        ? natureSystem._getSimDebug().pursuitUnits || null
        : null;
    if (elevatedHighways && typeof natureSystem.setRoadHeightSampler === "function") {
      natureSystem.setRoadHeightSampler(elevatedHighways.sampleRoadHeight);
    }
    if (typeof natureSystem.setBuildingCollider === "function") {
      natureSystem.setBuildingCollider(resolveNypdBuildingCollision);
    }
    if (typeof natureSystem.setOnCruiserWreckEvent === "function") {
      natureSystem.setOnCruiserWreckEvent(handleCruiserWreckEvent);
    }
    if (typeof natureSystem.getParkTreeTrunks === "function") {
      worldPhysics.registerTreeTrunks(natureSystem.getParkTreeTrunks());
    }
    natureSystem.setTrafficVisible(lastTrafficVisible);
    await compileObjectParallelAsync(natureSystem.group, scene);
    cityRoot.add(natureSystem.group);
    registerStreetZoneMeshes(natureSystem.group, true);
    camCtrl.setTaxiProvider(natureSystem);
    if (gtaWeapons && typeof gtaWeapons.setCallbacks === "function") {
      gtaWeapons.setCallbacks({ natureSystem });
    }
    const camAglNature = camera.position.y - terrain.sample(camera.position.x, camera.position.z);
    if (!skipTrafficFlag && camAglNature <= 220.0 && typeof natureSystem.setWarmup === "function") {
      natureSystem.setWarmup(true, camera);
      naturePsoWarmFrames = 1;
    }
    natureSystem.update(0, sky.getNightFactor(), simElapsed, camera.position);
    updateShadowCulling();
    return sys;
  }

  function ensureLegacyWorldHydrated() {
    if (legacyHydrated) return Promise.resolve(true);
    if (legacyHydratingPromise) return legacyHydratingPromise;
    legacyHydratingPromise = (async () => {
      try {
        if (!pedSystem) {
          const pSys = await buildPedestrians("/data/ped_paths.bin", terrain.sample);
          if (pSys) mountPedestrianSystem(pSys);
        }
        if (!natureSystem || natureSystem.skipTraffic) {
          await mountTreesAndTraffic(false);
        }
        if (!streetSystem) {
          const { buildStreetFurniture } = await import("./world/streetFurniture.js");
          const sSys = await buildStreetFurniture("/data/street_props.bin", {
            sampleTerrain: terrain.sample,
            trafficGraph: trafficGraphRaw || undefined,
            sidewalksGeo: sidewalksGeo?.getAttribute("position")?.array ? sidewalksGeo : undefined,
          });
          streetSystem = sSys;
          lastStreetShadowsOn = true;
          streetSystem.group.visible = detailsOn;
          await compileObjectParallelAsync(streetSystem.group, scene);
          cityRoot.add(streetSystem.group);
          registerStreetZoneMeshes(streetSystem.group, false);
          if (typeof streetSystem.getDestructiblePropData === "function") {
            worldPhysics.registerStreetProps(streetSystem.getDestructiblePropData(), streetSystem);
          }
          if (typeof streetSystem.getParkedCarColliderData === "function") {
            worldPhysics.registerParkedCars(streetSystem.getParkedCarColliderData(), streetSystem);
            parkedCarsRegisteredInWorldPhysics = true;
          }
          if (buildingDestruction && typeof buildingDestruction.setStreetSystem === "function") {
            buildingDestruction.setStreetSystem(streetSystem);
          }
          if (typeof streetSystem.count === "number" && streetSystem.count > 0) {
            liveStreetPropCount = streetSystem.count;
            updateCityStatsLine();
          }
        }
        if (!rooftopSystem) {
          const { buildRooftopDetails } = await import("./world/rooftopDetails.js");
          const rSys = await buildRooftopDetails("/data/rooftops.bin");
          rooftopSystem = rSys;
          rooftopSystem.group.visible = detailsOn;
          await compileObjectParallelAsync(rooftopSystem.group, scene);
          cityRoot.add(rooftopSystem.group);
          if (typeof rooftopSystem.hidePropsInFootprint === "function" && pendingHiddenRooftops.size > 0) {
            for (const entry of pendingHiddenRooftops.values()) {
              rooftopSystem.hidePropsInFootprint(
                entry.bin,
                entry.cx,
                entry.cz,
                entry.halfW,
                entry.halfD,
                entry.cosRot,
                entry.sinRot,
                2.5,
                entry.minY
              );
            }
          }
          registerShadowMeshList(rooftopSystem.group, rooftopShadowMeshes);
          lastRooftopShadowCast = true;
          if (typeof rooftopSystem.count === "number" && rooftopSystem.count > 0) {
            liveRooftopPropCount = rooftopSystem.count;
            updateCityStatsLine();
          }
        }
        legacyHydrated = true;
        window.__NYC_STREAM_STATE__.livingReady = true;
        syncCrisisWorldIsolation();
        sky.invalidateShadows();
        updateShadowCulling();
        return true;
      } catch (err) {
        console.warn("Legacy world hydration failed:", err);
        return false;
      } finally {
        legacyHydratingPromise = null;
      }
    })();
    return legacyHydratingPromise;
  }

  async function streamRemainingWorld() {
    if (streamingPill) streamingPill.classList.remove("hidden");
    if (streamingPillText) {
      streamingPillText.textContent = `低内存流式模式 · 已载入 ${loadedChunks}/${totalChunks} 核心街区`;
    }

    await nextFrameFast();
    await nextFrameFast();
    await yieldBreath(350);

    tunnelsWarmDone = true;
    pedWarmDone = true;

    // Crisis boot: mount lightweight park trees ONLY (skip 1,200 traffic cars, pedestrians, street props, rooftops)
    try {
      await mountTreesAndTraffic(!legacyGtaEnabled);
    } catch (err) {
      console.warn("Wave A lightweight trees failed:", err);
    }

    // Background multi-core FXC compilation for destruction/tactical shaders
    try {
      const dmgProxyGeo = new THREE.BufferGeometry();
      dmgProxyGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
      dmgProxyGeo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
      dmgProxyGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2));
      dmgProxyGeo.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(9), 3, true));
      dmgProxyGeo.setAttribute("aMeta", new THREE.BufferAttribute(new Uint8Array(12), 4, true));
      const dmgProxyMesh = new THREE.Mesh(dmgProxyGeo, getDestructibleBuildingMaterial());
      dmgProxyMesh.receiveShadow = true;
      dmgProxyMesh.castShadow = true;
      kickCompileObject(dmgProxyMesh, scene);
      if (!tacticalBuildingMat) tacticalBuildingMat = createTacticalBuildingMaterial(buildingMat);
      const xrayProxyMesh = new THREE.Mesh(dmgProxyGeo, tacticalBuildingMat);
      xrayProxyMesh.receiveShadow = true;
      xrayProxyMesh.castShadow = true;
      kickCompileObject(xrayProxyMesh, scene);
      tacticalMatReady = true;
      lastRevealSwapFrame = -99;
      dmgProxyGeo.dispose();
      if (roadMarkingsMesh) kickCompileObject(roadMarkingsMesh, scene);
      if (mediansMesh) kickCompileObject(mediansMesh, scene);
      if (buildingDestruction && buildingDestruction.group) {
        kickCompileObject(buildingDestruction.group, scene);
      }
    } catch (bgCompileErr) {
      console.warn("[ParallelPSO] background kick skipped:", bgCompileErr);
    }

    // Stream strictly chunks near active sector (<= MAX_RESIDENT_CHUNKS), leave distant chunks unloaded until visited!
    const actSec = crisisSectors.getSector(crisisSectors.getActiveSectorId());
    if (actSec) {
      updateBuildingChunkStreaming(actSec.x, actSec.z, 120, simElapsed, true);
    }

    bootMetrics.fullStreamMs = Math.round(performance.now() - bootT0);
    window.__NYC_STREAM_STATE__.loadedChunks = loadedChunkMap.size;
    window.__NYC_STREAM_STATE__.done = true;
    window.__NYC_STREAMING_DONE__ = true;

    if (streamingPill) streamingPill.classList.add("done");
    if (streamingPillText) {
      streamingPillText.textContent = `低内存流式就绪 (${loadedChunkMap.size}/${totalChunks} 活跃区块)`;
    }
    setTimeout(() => streamingPill && streamingPill.classList.add("fade-out"), 1400);
    setTimeout(() => streamingPill && streamingPill.classList.add("hidden"), 1950);
  }

  streamRemainingWorld().catch((err) => {
    console.warn("Background streaming error:", err);
  });

  // ---------- 14. STRICT 60.000 FPS Frame-Paced Animation Loop (Zero Per-Frame GC Allocations!) ----------
  window.addEventListener("resize", () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    currentMaxDpr = computeOptimalMaxDpr(w, h, window.devicePixelRatio, currentQuality);
    framePacer.applyScaleToRenderer(renderer, postProcess, w, h, currentMaxDpr, currentQuality);
    sky.invalidateShadows();
  });

  // Reusable preallocated per-frame structs (STRICT 0 GC!)
  const _nearbyVehBuf = [];
  const _emptyBlips = [];
  const _camForward = new THREE.Vector3();
  const _gameplayPlayerPos = { x: 0, y: 0, z: 0, isOnFoot: false };
  const _gameplayPlayerVel = { x: 0, z: 0, isOnFoot: false };
  const _hudWeaponScratch = {
    id: "pistol",
    nameZh: "9mm 战术手枪",
    ammo: 15,
    reserve: 120,
    magSize: 15,
    reserveMax: 120,
    isReloading: false,
    plantedC4Count: 0,
  };
  const _bgmCtx = { isNight: false, isRaining: false, inCar: false };
  let lastBgmNight = null;
  let lastBgmRaining = null;
  let lastBgmInCar = null;
  const _gtaHudState = {
    dt: 1 / 60,
    cash: 25000,
    totalIncomePerCycle: 0,
    wantedStars: 0,
    isEvading: false,
    evadeProgress01: 0,
    characterActive: false,
    phoneOpen: false,
    weapon: _hudWeaponScratch,
    isAiming: false,
    isSprinting: false,
    activeMission: null,
    hp: 100,
    armor: 100,
    combo: 0,
    comboTimer01: 0,
    comboMultiplier: 1.0,
    comboTierLabel: "",
    nearCar: null,
    contextPrompt: "",
  };
  const _radarState = {
    x: 0,
    z: 0,
    headingRad: 0,
    headingConvention: "posZ_ccw",
    forwardX: NaN,
    forwardZ: NaN,
    speedKmh: 0,
    cameraAltitude: 0,
    driving: false,
    onFoot: false,
    health01: 1.0,
    boost01: 1.0,
    boosting: false,
    sirenOn: false,
    streetName: "",
    neighborhood: "",
    nearbyVehicles: _nearbyVehBuf,
    missionWaypoint: null,
    pursuitBlips: _emptyBlips,
    cityWarBlips: _emptyBlips,
    wantedStars: 0,
    dt: 1 / 60,
  };
  const _chromeState = {
    hour: currentHour,
    weather: currentWeather,
    fps: 60,
    targetFps: 60,
    syncMode: framePacer.getSyncMode(),
    mode: "orbit",
    neighborhood: "",
    viaductName: "",
    onElevatedDeck: false,
    elevationAboveGround: 0,
  };
  let lastDrawerSyncKey = "";
  let lastPushedWantedStars = -1;
  const _telState = {
    lat: 40.7484,
    lon: -73.9857,
    altM: 520,
    drawCalls: 0,
    triangles: 0,
  };
  const _mapPlayerState = {
    x: 0,
    z: 0,
    headingRad: 0,
    headingConvention: "posZ_ccw",
    forwardX: NaN,
    forwardZ: NaN,
  };

  let uiTimer = 0;
  let lowHeadroomSec = 0;
  let highHeadroomSec = 0;
  const RADAR_UPDATE_INTERVAL_SEC = 0.04; // 25 Hz (>= 40ms) gtaRadar Canvas redraw throttle
  let radarAccumSec = 0;
  let radarUpdatedOnce = false;
  let lastRadarDriving = false;
  let lastRadarOnFoot = false;
  let lastRadarWantedStars = -1;
  let lastShadowPedEventSeq = 0;
  let pedAirborneShadowFrames = 0;

  function animate(now) {
    if (isTabHidden) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(animate);
    const pace = framePacer.beginFrame(now);
    if (!pace.shouldRender) return;
    if (pace.scaleChanged) {
      framePacer.applyScaleToRenderer(
        renderer,
        postProcess,
        window.innerWidth,
        window.innerHeight,
        currentMaxDpr,
        currentQuality
      );
    }

    const frameWorkStart = performance.now();
    const dt = pace.dt; // Locked 1/60s cadence when 60 FPS lock is ON!
    simElapsed += dt;
    const elapsed = simElapsed;

    const drivingNow = isDriving();
    const onFootNow = isOnFoot();
    if (!drivingNow && !onFootNow) {
      camCtrl.update(dt);
    }

    if (hourGlide) {
      hourGlide.t += dt / hourGlide.duration;
      const u = Math.min(1, hourGlide.t);
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      currentHour = THREE.MathUtils.lerp(hourGlide.startHour, hourGlide.targetHour, ease);
      if (minimalChrome) minimalChrome.setTime(currentHour);
      if (studioDrawer) studioDrawer.setState({ hour: currentHour });
      if (radialWheel) radialWheel.setState({ hour: currentHour });
      if (u >= 1) {
        currentHour = hourGlide.targetHour;
        if (minimalChrome) minimalChrome.setTime(currentHour);
        if (studioDrawer) studioDrawer.setState({ hour: currentHour });
        if (radialWheel) radialWheel.setState({ hour: currentHour });
        hourGlide = null;
      }
    }

    // Step GTA playable vehicle OR 3rd-person protagonist first so camera, shadows & weapons stay 100% in phase
    let activeTel = null;
    let activeCharSt = null;
    if (drivingNow) {
      activeTel = playerVehicle.step(dt, sky.getNightFactor());
      camCtrl.orbit.target.set(activeTel.x, activeTel.y, activeTel.z);
      drivingHud.update(activeTel);
      const hl = playerVehicle.getHeadlightState();
      updateStreetHeadlights(surfaceMaterials, hl.pos, hl.dir, hl.active);
    } else if (onFootNow) {
      activeCharSt = playerCharacter.update(dt, elapsed);
      camCtrl.orbit.target.set(activeCharSt.x, activeCharSt.y + 1.4, activeCharSt.z);
      if (possessedMobileSquadIdx >= 0 && tacticalUnits) {
        tacticalUnits.setPossessedSquad(possessedMobileSquadIdx, {
          x: activeCharSt.x,
          y: activeCharSt.y,
          z: activeCharSt.z,
          yaw: activeCharSt.camYaw ?? activeCharSt.yaw ?? 0,
        });
      }
      if (isPrimaryFireHeld && !(gtaSmartphone && gtaSmartphone.isOpen())) {
        fireCurrentWeapon(true);
      }
    }

    // Step GTA-5 6-Weapon Ballistics, Physical RPG-7 Rockets, Sticky C4 & Tracers (0 idle DCs!)
    if (gtaWeapons) {
      gtaWeapons.update(dt, elapsed);
    }

    // Step 48k-collider GTA World Physics (dynamic tumbling props, sliding parked cars, hydrant geysers, sparks & glass!)
    worldPhysics.step(dt, elapsed);

    // Step GTA-5 Gameplay Loop (missions, passive property income, wanted heat & NYPD pursuit sync!)
    let gpState = null;
    if (gtaGameplay) {
      if (drivingNow && activeTel) {
        _gameplayPlayerPos.x = activeTel.x;
        _gameplayPlayerPos.y = activeTel.y;
        _gameplayPlayerPos.z = activeTel.z;
        const spd = Number.isFinite(activeTel.speedMs) ? activeTel.speedMs : 0;
        _gameplayPlayerVel.x = Math.sin(activeTel.headingRad || 0) * spd;
        _gameplayPlayerVel.z = Math.cos(activeTel.headingRad || 0) * spd;
      } else if (onFootNow && activeCharSt) {
        _gameplayPlayerPos.x = activeCharSt.x;
        _gameplayPlayerPos.y = activeCharSt.y;
        _gameplayPlayerPos.z = activeCharSt.z;
        _gameplayPlayerVel.x = activeCharSt.vx || 0;
        _gameplayPlayerVel.z = activeCharSt.vz || 0;
      } else {
        _gameplayPlayerPos.x = camCtrl.orbit.target.x;
        _gameplayPlayerPos.y = camCtrl.orbit.target.y;
        _gameplayPlayerPos.z = camCtrl.orbit.target.z;
        _gameplayPlayerVel.x = 0;
        _gameplayPlayerVel.z = 0;
      }
      _gameplayPlayerPos.isOnFoot = onFootNow;
      _gameplayPlayerVel.isOnFoot = onFootNow;
      gtaGameplay.update(dt, _gameplayPlayerPos, drivingNow);
      gpState = gtaGameplay.getState();

      if (natureSystem && typeof natureSystem.setWantedLevel === "function") {
        if (gpState.wantedStars > 0 || gpState.wantedStars !== lastPushedWantedStars) {
          lastPushedWantedStars = gpState.wantedStars;
          natureSystem.setWantedLevel(gpState.wantedStars, _gameplayPlayerPos, _gameplayPlayerVel, onFootNow);
        }
      }
    }

    sky.keepCentered(camera.position);
    cloudSystem.keepCentered(camera.position);

    const envState = applySkyState(elapsed);
    const nightFactor =
      envState && typeof envState.nightFactor === "number"
        ? envState.nightFactor
        : sky.getNightFactor();

    // Dynamic Multi-Scene World BGM context update (0-GC scratch object!)
    const currentRainAmount =
      envState && Number.isFinite(envState.rain)
        ? envState.rain
        : currentWeather === "neon_rain" || currentWeather === "rain" || currentWeather === "midnight_rain"
          ? 0.96
          : currentWeather === "after_rain"
            ? 0.35
            : 0.0;
    const bgmIsNightNow = nightFactor > 0.35;
    const bgmIsRainingNow =
      currentRainAmount > 0.15 ||
      currentWeather === "neon_rain" ||
      currentWeather === "after_rain" ||
      currentWeather === "midnight_rain";
    _bgmCtx.isNight = bgmIsNightNow;
    _bgmCtx.isRaining = bgmIsRainingNow;
    _bgmCtx.inCar = drivingNow;
    if (
      bgmIsNightNow !== lastBgmNight ||
      bgmIsRainingNow !== lastBgmRaining ||
      drivingNow !== lastBgmInCar
    ) {
      lastBgmNight = bgmIsNightNow;
      lastBgmRaining = bgmIsRainingNow;
      lastBgmInCar = drivingNow;
      if (typeof drivingAudio.updateBgmContext === "function") {
        drivingAudio.updateBgmContext(_bgmCtx);
      }
    }

    // Step Real-Time Teardown Voxel Building Destruction, Toppling Physics & Explosion VFX (0 idle DCs, 0 GC!)
    if (buildingDestruction && typeof buildingDestruction.update === "function") {
      buildingDestruction.update(
        dt,
        elapsed,
        nightFactor,
        envState.sunColor,
        riverWaterMat.uniforms.uSkyTint.value,
        camera.position
      );
      if (collapseShadowTimer > 0.0) {
        collapseShadowTimer = Math.max(0.0, collapseShadowTimer - dt);
        // Throttle collapse shadow invalidation to 30 Hz (>= 32ms, matching driving shadows -> +1.9ms/frame!)
        if (now - lastCollapseShadowMs >= 32.0 || collapseShadowTimer <= 0.0) {
          lastCollapseShadowMs = now;
          sky.invalidateShadows();
        }
      }
    }

    // Dynamic Shadow-Frustum Culling + Altitude-Adaptive Street-Level Building Chunk Culling!
    updateShadowCulling();

    if (cloudSystem && (!cloudSystem.group || cloudSystem.group.visible)) {
      cloudSystem.update(
        elapsed,
        envState.sunDir,
        envState.sunColor,
        envState.skyTop,
        envState.skyHorizon,
        nightFactor,
        envState.cloudCover,
        envState.skyMid,
        envState.warmHorizon
      );
    }

    updateAccentLights(nightFactor, elapsed);

    riverWaterMat.uniforms.uTime.value = elapsed;
    lakeWaterMat.uniforms.uTime.value = elapsed * 0.65;
    if (buildingMat.userData?.uniforms?.uTime) buildingMat.userData.uniforms.uTime.value = elapsed;

    heroSystem.update(elapsed, nightFactor);
    if (bridgeSystem.group.visible) bridgeSystem.update(nightFactor);
    if (outerBoroughs.group.visible) outerBoroughs.update(nightFactor);
    if (elevatedHighways && elevatedHighways.group.visible) elevatedHighways.update(nightFactor, elapsed);
    if (tunnelsSystem && tunnelsSystem.group.visible) tunnelsSystem.update(nightFactor, elapsed);
    crisisSectors.update(dt, elapsed, nightFactor, camera.position, camera.quaternion);
    const _actSecIdLoop = crisisSectors.getActiveSectorId();
    const _actSecLoop = crisisSectors.getSector(_actSecIdLoop);
    const _isCmdViewLoop = !drivingNow && !onFootNow && camCtrl.getMode() === "tactical";
    const _soldierPosLoop =
      onFootNow && activeCharSt
        ? activeCharSt
        : drivingNow && crisisVehicleMode && activeTel
          ? activeTel
          : null;
    const _isSoldierFieldActive = Boolean(_soldierPosLoop && (possessedMobileSquadIdx >= 0 || crisisVehicleMode));
    if (fogOfWar) {
      fogOfWar.update(
        dt,
        elapsed,
        _soldierPosLoop,
        _isSoldierFieldActive,
        tacticalUnits.getSquadStates(),
        zombieHorde,
        _isCmdViewLoop,
        camera
      );
    }
    if (zombieHorde?.setCommanderFogFilter) {
      zombieHorde.setCommanderFogFilter(_isCmdViewLoop && fogOfWar ? fogOfWar.isEnemyVisibleToCommander : null, _isCmdViewLoop);
    }
    if (cityWarSim?.setCommanderFogFilter) {
      cityWarSim.setCommanderFogFilter(_isCmdViewLoop && fogOfWar ? fogOfWar.isEnemyVisibleToCommander : null);
    }
    if (l4dInfectedPool) {
      camera.getWorldDirection(_camForward);
      const _hiddenSet = l4dInfectedPool.update(
        dt,
        elapsed,
        camera.position,
        _camForward,
        zombieHorde,
        (onFootNow && possessedMobileSquadIdx >= 0) || (drivingNow && crisisVehicleMode)
      );
      zombieHorde?.setRiggedHiddenIndices?.(_hiddenSet);
    }
    if (subwayDungeon) {
      subwayDungeon.setVisibleForContext(_soldierPosLoop, _isCmdViewLoop);
      // Aggressive Underground Subway Occlusion Culling: hide island surface layers while inside the sealed chamber!
      const _inSubCull = Boolean(
        onFootNow &&
        activeCharSt &&
        possessedMobileSquadIdx >= 0 &&
        subwayDungeon.isPointInSubway(activeCharSt.x, activeCharSt.z, activeCharSt.y)
      );
      if (_inSubCull !== wasUndergroundSubway) {
        wasUndergroundSubway = _inSubCull;
        const vis = !_inSubCull;
        if (landTiled) landTiled.setLayerVisible(vis);
        if (parksTiled) parksTiled.setLayerVisible(vis);
        if (roadsTiled) roadsTiled.setLayerVisible(vis);
        if (roadMarkingsTiled) roadMarkingsTiled.setLayerVisible(vis);
        if (sidewalksTiled) sidewalksTiled.setLayerVisible(vis);
        if (mediansTiled) mediansTiled.setLayerVisible(vis);
        if (plazasMesh) plazasMesh.visible = vis;
        if (heroSystem?.group) heroSystem.group.visible = vis;
        if (bridgeSystem?.group) bridgeSystem.group.visible = vis;
        if (outerBoroughs?.group) outerBoroughs.group.visible = vis;
        if (elevatedHighways?.group) elevatedHighways.group.visible = vis;
        if (cloudSystem?.group) cloudSystem.group.visible = vis;
        if (oceanPlane) oceanPlane.visible = vis;
        if (lakesMesh) lakesMesh.visible = vis;
        if (piersMesh) piersMesh.visible = vis;
        if (tunnelsSystem?.group) tunnelsSystem.group.visible = vis;
        if (tacticalUnits?.group) tacticalUnits.group.visible = vis;
        if (natureSystem?.group) natureSystem.group.visible = vis;
        if (streetSystem?.group) streetSystem.group.visible = vis;
        if (rooftopSystem?.group) rooftopSystem.group.visible = vis;
        if (crisisSectors?.group) crisisSectors.group.visible = vis;
        if (pedSystem?.group) pedSystem.group.visible = vis;
        if (worldPhysics?.group) worldPhysics.group.visible = vis;
        if (!vis) {
          for (let bi = 0; bi < buildingChunkMeshes.length; bi++) {
            buildingChunkMeshes[bi].visible = false;
          }
        } else {
          updateShadowCulling();
        }
      } else if (_inSubCull) {
        if (landTiled) landTiled.setLayerVisible(false);
        if (parksTiled) parksTiled.setLayerVisible(false);
        if (roadsTiled) roadsTiled.setLayerVisible(false);
        if (roadMarkingsTiled) roadMarkingsTiled.setLayerVisible(false);
        if (sidewalksTiled) sidewalksTiled.setLayerVisible(false);
        if (mediansTiled) mediansTiled.setLayerVisible(false);
        if (plazasMesh) plazasMesh.visible = false;
        if (heroSystem?.group) heroSystem.group.visible = false;
        if (elevatedHighways?.group) elevatedHighways.group.visible = false;
        if (natureSystem?.group) natureSystem.group.visible = false;
        if (streetSystem?.group) streetSystem.group.visible = false;
        if (rooftopSystem?.group) rooftopSystem.group.visible = false;
        if (crisisSectors?.group) crisisSectors.group.visible = false;
        if (pedSystem?.group) pedSystem.group.visible = false;
        if (worldPhysics?.group) worldPhysics.group.visible = false;
        for (let bi = 0; bi < buildingChunkMeshes.length; bi++) {
          buildingChunkMeshes[bi].visible = false;
        }
      }
    }
    if (airdropSystem) {
      airdropSystem.update(dt, elapsed);
    }
    if (onFootNow && activeCharSt && possessedMobileSquadIdx >= 0) {
      const _inSubNow = Boolean(subwayDungeon?.isPointInSubway(activeCharSt.x, activeCharSt.z, activeCharSt.y));
      if (flashlightOn || _inSubNow) {
        camera.getWorldDirection(_camForward);
        l4dFlashlight.position.copy(camera.position);
        l4dFlashlightTarget.position.copy(camera.position).addScaledVector(_camForward, 18.0);
        l4dFlashlight.intensity = 38.0;
      } else {
        l4dFlashlight.intensity = 0.0;
      }
    } else if (l4dFlashlight.intensity !== 0.0) {
      l4dFlashlight.intensity = 0.0;
    }
    if (drivingNow && crisisVehicleMode && activeTel && Math.abs(activeTel.speedMs || 0) > 3.5 && zombieHorde?.applyBlastDamage) {
      zombieHorde.applyBlastDamage(activeTel.x, activeTel.z, 3.6, 120);
    }
    if (zombieHorde && tacticalUnits && !(tacticalPaused && camCtrl.getMode() === "tactical")) {
      zombieHorde.update(
        dt,
        elapsed,
        tacticalUnits.getSquadStates(),
        tacticalUnits.getBarricades(),
        _actSecLoop,
        tacticalUnits.getObjectives(),
        camera
      );
    }
    tacticalUnits.update(dt, elapsed, nightFactor, tacticalPaused && camCtrl.getMode() === "tactical", camera);
    if (cityWarSim && !(tacticalPaused && camCtrl.getMode() === "tactical")) {
      cityWarSim.update(dt, elapsed, _actSecIdLoop, _actSecLoop, zombieHorde, tacticalUnits, camera);
    }
    updateTacticalRevealChunks();
    const _streamCamAGL = Math.max(0.0, camera.position.y - terrain.sample(camera.position.x, camera.position.z));
    if (drivingNow && activeTel) {
      updateBuildingChunkStreaming(activeTel.x, activeTel.z, _streamCamAGL, elapsed);
    } else if (onFootNow && activeCharSt) {
      updateBuildingChunkStreaming(activeCharSt.x, activeCharSt.z, _streamCamAGL, elapsed);
    } else if (camCtrl.getMode() === "tactical") {
      const _sf = camCtrl.getTacticalFocus();
      updateBuildingChunkStreaming(_sf.x, _sf.z, _streamCamAGL, elapsed);
    } else {
      updateBuildingChunkStreaming(camCtrl.orbit.target.x, camCtrl.orbit.target.z, _streamCamAGL, elapsed);
    }
    let _p25ContextHint = "";
    if (onFootNow && activeCharSt && possessedMobileSquadIdx >= 0) {
      const _subPr = subwayDungeon?.getEntrancePrompt(activeCharSt.x, activeCharSt.z, activeCharSt.y);
      if (_subPr?.label) {
        _p25ContextHint = _subPr.label;
      } else if (airdropSystem) {
        const _nd = airdropSystem.findNearestInteractiveDrop(activeCharSt.x, activeCharSt.z, 8.0);
        if (_nd) {
          _p25ContextHint =
            _nd.type === "tank"
              ? "按 [F] 登上空投 M1A2 坦克 (第一人称)"
              : _nd.type === "humvee"
                ? "按 [F] 驾驶空投装甲车"
                : "按 [E] 拾取空投补给箱";
        }
      }
    }
    if (tacticalHud) {
      tacticalHud.update(
        tacticalUnits,
        crisisSectors,
        camera,
        drivingNow ? "drive" : onFootNow ? "character" : camCtrl.getMode(),
        camCtrl.isTacticalAtlas(),
        zombieHorde,
        {
          cityWarSim,
          getMemoryStats,
          possessedSquadIdx: possessedMobileSquadIdx,
          viewMode: playerCharacter ? playerCharacter.getViewMode() : "fps",
          playerPos: _soldierPosLoop,
          fogOfWar,
          flashlightOn,
          crisisVehicleMode,
          contextHint: _p25ContextHint,
        }
      );
    }
    const _tacActiveLoop = camCtrl.getMode() === "tactical";
    const _tacAtlasLoop = _tacActiveLoop && camCtrl.isTacticalAtlas();
    const _tacFocusLoop = _tacActiveLoop ? camCtrl.getTacticalFocus() : null;
    if (natureSystem) {
      natureSystem.update(
        dt,
        nightFactor,
        elapsed,
        camera.position,
        _tacFocusLoop,
        _tacActiveLoop ? (_tacAtlasLoop ? 680 : Math.max(145, _tacFocusLoop.span * 1.65)) : Infinity
      );
      if (pursuitUnitsRef) sweepPursuitCruiserDestructions("combat");
    }
    stepWreckTrailVfx(dt);
    if (pedSystem) pedSystem.update(dt, elapsed, envState?.wetness ?? 0, camera.position);
    if (rooftopSystem && rooftopSystem.group.visible) {
      rooftopSystem.update(
        elapsed,
        nightFactor,
        camera.position,
        _tacFocusLoop,
        _tacActiveLoop ? 750 : Infinity
      );
    }
    if (streetSystem && streetSystem.group.visible) {
      streetSystem.update(
        elapsed,
        nightFactor,
        camera.position.y,
        camera.position.x,
        camera.position.z
      );
      // Re-assert street/mid-altitude zone culling & shadow policy after streetSystem.update()
      const camX = camera.position.x;
      const camZ = camera.position.z;
      const camAGL = Math.max(0.0, camera.position.y - terrain.sample(camX, camZ));
      const hEff = camera.position.y < camAGL ? camera.position.y : camAGL;
      if (camAGL <= 220.0) {
        applyStreetLevelZoneCulling(
          camX,
          camZ,
          camAGL,
          hEff,
          typeof sky.getShadowBounds === "function" ? sky.getShadowBounds() : null
        );
      }
    }

    // 60 FPS Zero-GC Rotating 2.5D Vector GPS Radar Update (+ Mission Waypoint & NYPD Pursuit Blips!)
    let radarX;
    let radarZ;
    if (drivingNow && activeTel) {
      radarX = activeTel.x;
      radarZ = activeTel.z;
      _radarState.x = radarX;
      _radarState.z = radarZ;
      _radarState.headingRad = activeTel.headingRad;
      _radarState.headingConvention = "posZ_ccw";
      _radarState.forwardX = NaN;
      _radarState.forwardZ = NaN;
      _radarState.speedKmh = activeTel.kmh;
      _radarState.cameraAltitude = 0;
      _radarState.driving = true;
      _radarState.onFoot = false;
      _radarState.health01 = activeTel.health01;
      _radarState.boost01 = activeTel.boost01;
      _radarState.boosting = activeTel.boosting;
      _radarState.sirenOn = activeTel.sirenOn;
      _radarState.streetName = activeTel.streetName;
      _radarState.neighborhood = activeTel.neighborhood;
    } else if (onFootNow && activeCharSt) {
      radarX = activeCharSt.x;
      radarZ = activeCharSt.z;
      camera.getWorldDirection(_camForward);
      _radarState.x = radarX;
      _radarState.z = radarZ;
      _radarState.headingRad = 0;
      _radarState.headingConvention = "compass";
      _radarState.forwardX = _camForward.x;
      _radarState.forwardZ = _camForward.z;
      _radarState.speedKmh = activeCharSt.speed * 3.6;
      _radarState.cameraAltitude = 0;
      _radarState.driving = false;
      _radarState.onFoot = true;
      _radarState.health01 = activeCharSt.hp * 0.01;
      _radarState.boost01 = activeCharSt.armor * 0.01;
      _radarState.boosting = activeCharSt.isSprinting;
      _radarState.sirenOn = false;
      _radarState.streetName = "";
      _radarState.neighborhood = lookupRoamNeighborhood(radarX, radarZ);
    } else {
      const camModeNow = camCtrl.getMode();
      const useCamPos = camModeNow === "fly" || camModeNow === "street" || camModeNow === "taxi";
      radarX = useCamPos ? camera.position.x : camCtrl.orbit.target.x;
      radarZ = useCamPos ? camera.position.z : camCtrl.orbit.target.z;
      camera.getWorldDirection(_camForward);
      _radarState.x = radarX;
      _radarState.z = radarZ;
      _radarState.headingRad = 0;
      _radarState.headingConvention = "compass";
      _radarState.forwardX = _camForward.x;
      _radarState.forwardZ = _camForward.z;
      _radarState.speedKmh = 0;
      _radarState.cameraAltitude = camera.position.y;
      _radarState.driving = false;
      _radarState.onFoot = false;
      _radarState.health01 = 1.0;
      _radarState.boost01 = 1.0;
      _radarState.boosting = false;
      _radarState.sirenOn = false;
      _radarState.streetName = "";
      _radarState.neighborhood = lookupRoamNeighborhood(radarX, radarZ);
    }
    const radarWantedStars = gpState ? gpState.wantedStars : 0;
    radarAccumSec += dt;
    const radarUrgent =
      !radarUpdatedOnce ||
      drivingNow !== lastRadarDriving ||
      onFootNow !== lastRadarOnFoot ||
      radarWantedStars !== lastRadarWantedStars;
    const effRadarInterval =
      _tacActiveLoop && !drivingNow && !onFootNow ? 0.25 : RADAR_UPDATE_INTERVAL_SEC;
    if (radarUrgent || radarAccumSec >= effRadarInterval) {
      if (natureSystem && typeof natureSystem.getNearbyVehicles === "function") {
        natureSystem.getNearbyVehicles(radarX, radarZ, 650, _nearbyVehBuf);
      } else {
        _nearbyVehBuf.length = 0;
      }
      _radarState.missionWaypoint = gtaGameplay ? gtaGameplay.getActiveWaypoint() : null;
      _radarState.pursuitBlips =
        natureSystem && typeof natureSystem.getPursuitBlips === "function"
          ? natureSystem.getPursuitBlips()
          : _emptyBlips;
      _radarState.cityWarBlips =
        cityWarSim && typeof cityWarSim.getRadarBlips === "function"
          ? cityWarSim.getRadarBlips()
          : _emptyBlips;
      if (fogOfWar) {
        const _pInFog =
          _isSoldierFieldActive && _soldierPosLoop
            ? !fogOfWar.isPlayerExactVisibleToCommander(_soldierPosLoop.x, _soldierPosLoop.z)
            : false;
        const _adState = airdropSystem ? airdropSystem.getState() : null;
        _radarState.fogOverlay = {
          ...fogOfWar.getMinimapOverlay(),
          playerFoggedCell: _pInFog ? fogOfWar.worldToGridCell(_soldierPosLoop.x, _soldierPosLoop.z) : null,
          airdrops: _adState
            ? [
                ...(_adState.active ? [{ x: _adState.active.tx, z: _adState.active.tz, type: _adState.active.type }] : []),
                ...(_adState.landed || []),
              ]
            : [],
        };
        _radarState.commanderFogMode = _isCmdViewLoop;
        _radarState.playerInFog = _pInFog;
      }
      _radarState.wantedStars = radarWantedStars;
      _radarState.dt = radarUrgent && radarAccumSec < 0.001 ? dt : radarAccumSec;
      gtaRadar.update(_radarState);
      radarAccumSec = 0;
      radarUpdatedOnce = true;
      lastRadarDriving = drivingNow;
      lastRadarOnFoot = onFootNow;
      lastRadarWantedStars = radarWantedStars;
    }

    // Zero-GC GTA-5 Combat, Economy, Wanted, Mission & Carjack Prompt HUD Update
    if (gtaHud && gpState) {
      const ws = gtaWeapons ? gtaWeapons.getWeaponState() : null;
      if (ws) {
        _hudWeaponScratch.id = ws.id;
        _hudWeaponScratch.nameZh = ws.name;
        _hudWeaponScratch.ammo = ws.ammo;
        _hudWeaponScratch.reserve = ws.reserve;
        _hudWeaponScratch.magSize = ws.magSize;
        _hudWeaponScratch.reserveMax = ws.reserveMax;
        _hudWeaponScratch.isReloading = Boolean(ws.reloading);
        _hudWeaponScratch.plantedC4Count = ws.plantedC4Count || 0;
      }
      _gtaHudState.dt = dt;
      _gtaHudState.cash = gpState.cash;
      _gtaHudState.totalIncomePerCycle = gpState.totalIncomePerCycle;
      _gtaHudState.wantedStars = gpState.wantedStars;
      _gtaHudState.isEvading = gpState.isEvading;
      _gtaHudState.evadeProgress01 = gpState.evadeProgress01;
      _gtaHudState.characterActive = onFootNow;
      _gtaHudState.phoneOpen = Boolean(gtaSmartphone && gtaSmartphone.isOpen());
      _gtaHudState.isAiming = Boolean(onFootNow && activeCharSt && activeCharSt.isAiming);
      _gtaHudState.isSprinting = Boolean(onFootNow && activeCharSt && activeCharSt.isSprinting);
      _gtaHudState.activeMission = gpState.activeMission;
      _gtaHudState.hp = activeCharSt ? activeCharSt.hp : 100;
      _gtaHudState.armor = activeCharSt ? activeCharSt.armor : 100;
      _gtaHudState.combo = gpState.combo || 0;
      _gtaHudState.comboTimer01 = gpState.comboTimer01 || 0;
      _gtaHudState.comboMultiplier = gpState.comboMultiplier || 1.0;
      _gtaHudState.comboTierLabel = gpState.comboTierLabel || "";
      _gtaHudState.nearCar =
        onFootNow && activeCharSt && !_gtaHudState.phoneOpen
          ? scanNearestEnterableCar(activeCharSt.x, activeCharSt.z)
          : null;
      _gtaHudState.contextPrompt = "";
      gtaHud.update(_gtaHudState);
    }

    // Smart motion-gated shadow-map refresh right before rendering (0 refreshes when static, uniform street shadows!)
    let moveSpeedMps =
      drivingNow && activeTel
        ? Number.isFinite(activeTel.speedMps)
          ? activeTel.speedMps
          : activeTel.speedMs
        : onFootNow && activeCharSt
          ? activeCharSt.speed
          : NaN;
    if (drivingNow && activeTel) {
      if (
        activeTel.worldEventSeq !== lastShadowPedEventSeq &&
        activeTel.lastWorldEvent &&
        activeTel.lastWorldEvent.type === "pedestrian"
      ) {
        lastShadowPedEventSeq = activeTel.worldEventSeq;
        pedAirborneShadowFrames = 240; // ~4s of 30 Hz flying-pedestrian shadow tracking even if braking to a stop
      }
      if (pedAirborneShadowFrames > 0) {
        pedAirborneShadowFrames--;
        moveSpeedMps = Math.max(Number.isFinite(moveSpeedMps) ? moveSpeedMps : 0, 2.0);
      }
    } else {
      pedAirborneShadowFrames = 0;
    }
    sky.updateShadowRefresh(
      renderer,
      camera.position,
      envState.sunDir,
      drivingNow,
      forceShadowNow,
      moveSpeedMps
    );
    forceShadowNow = false;

    camTraumaApplied = false;
    if (camTrauma > 0.001) {
      camTrauma = Math.max(0.0, camTrauma - dt * 1.45);
      if (!drivingNow && !onFootNow && camTrauma > 0.001) {
        const amp = camTrauma * camTrauma * Math.min(2.6, Math.max(0.35, camera.position.y * 0.0045));
        _camTraumaOffset.set(
          Math.sin(elapsed * 57.3) * amp,
          Math.cos(elapsed * 49.1) * amp * 0.72,
          Math.sin(elapsed * 63.7 + 1.1) * amp * 0.85
        );
        camera.position.add(_camTraumaOffset);
        camera.updateMatrixWorld();
        camTraumaApplied = true;
      }
    }

    renderer.info.reset();
    postProcess.render(dt, envState);
    if (bootMetrics.firstFrameMs === 0) {
      bootMetrics.firstFrameMs = Math.round(performance.now() - bootT0);
    }

    if (camTraumaApplied) {
      camera.position.sub(_camTraumaOffset);
      camera.updateMatrixWorld();
      camTraumaApplied = false;
    }

    if (streetPsoWarmFrames > 0) {
      streetPsoWarmFrames--;
      if (streetPsoWarmFrames === 0) {
        sky.invalidateShadows();
        updateShadowCulling();
      }
    }
    if (naturePsoWarmFrames > 0) {
      naturePsoWarmFrames--;
      if (naturePsoWarmFrames === 0 && natureSystem && typeof natureSystem.setWarmup === "function") {
        natureSystem.setWarmup(false);
      }
    }
    if (pedPsoWarmFrames > 0) {
      pedPsoWarmFrames--;
      if (pedPsoWarmFrames === 0 && pedSystem && typeof pedSystem.setWarmup === "function") {
        pedSystem.setWarmup(false);
      }
    }
    if (tunnelsPsoWarmFrames > 0) {
      tunnelsPsoWarmFrames--;
      if (tunnelsPsoWarmFrames === 0 && tunnelsSystem && typeof tunnelsSystem.setWarmup === "function") {
        tunnelsSystem.setWarmup(false);
      }
    }

    const renderEndNow = performance.now();
    const scaleChangedAfter = framePacer.endFrame(renderEndNow, renderEndNow - frameWorkStart);
    if (scaleChangedAfter) {
      framePacer.applyScaleToRenderer(
        renderer,
        postProcess,
        window.innerWidth,
        window.innerHeight,
        currentMaxDpr,
        currentQuality
      );
    }

    // Lightweight throttled HUD telemetry (~6 Hz, zero-GC!)
    uiTimer += dt;
    if (uiTimer >= 0.16) {
      const gps = localToLatLon(radarX, radarZ);
      const displayFps = Math.round(framePacer.getDisplayFps(now));
      const syncModeNow = framePacer.getSyncMode();
      const targetFpsNow = framePacer.getTargetFps();

      // Auto-headroom thermal/contention governor:
      // - "ultra": sheds heavy SSAO/God-Rays quickly when sustained <52 FPS or >14.5ms
      // - "high" (discrete GPUs): auto-bypasses 13-pass EffectComposer to direct AgX when sustained <50 FPS
      const pStats = framePacer.getStats();
      if (currentQuality === "ultra" && !postProcess.isEcoMode?.() && typeof postProcess.setAutoShedCinematic === "function") {
        const shedding = Boolean(postProcess.isAutoShedCinematic?.());
        if (!shedding && (displayFps < 52 || pStats.emaWorkMs > 14.5)) {
          lowHeadroomSec += uiTimer;
          highHeadroomSec = 0;
          if (lowHeadroomSec >= 0.8) {
            postProcess.setAutoShedCinematic(true);
            lowHeadroomSec = 0;
          }
        } else if (shedding && displayFps >= 58 && pStats.emaWorkMs < 8.5) {
          highHeadroomSec += uiTimer;
          lowHeadroomSec = 0;
          if (highHeadroomSec >= 5.0) {
            postProcess.setAutoShedCinematic(false);
            highHeadroomSec = 0;
          }
        } else {
          lowHeadroomSec = Math.max(0, lowHeadroomSec - uiTimer * 0.5);
          highHeadroomSec = Math.max(0, highHeadroomSec - uiTimer * 0.5);
        }
      } else if (
        currentQuality === "high" &&
        !isIntegratedGpu &&
        !postProcess.isEcoMode?.() &&
        typeof postProcess.setAutoFastCrisp === "function"
      ) {
        const fastCrisp = Boolean(postProcess.isAutoFastCrisp?.());
        if (!fastCrisp && displayFps > 0 && displayFps < 50) {
          lowHeadroomSec += uiTimer;
          highHeadroomSec = 0;
          if (lowHeadroomSec >= 1.2) {
            postProcess.setAutoFastCrisp(true);
            lowHeadroomSec = 0;
          }
        } else if (fastCrisp && displayFps >= 59 && pStats.emaWorkMs < 8.0) {
          highHeadroomSec += uiTimer;
          lowHeadroomSec = 0;
          if (highHeadroomSec >= 6.0) {
            postProcess.setAutoFastCrisp(false);
            highHeadroomSec = 0;
          }
        } else {
          lowHeadroomSec = Math.max(0, lowHeadroomSec - uiTimer * 0.5);
          highHeadroomSec = Math.max(0, highHeadroomSec - uiTimer * 0.5);
        }
      }

      _chromeState.hour = currentHour;
      _chromeState.weather = currentWeather;
      _chromeState.fps = displayFps > 0 ? displayFps : Math.round(targetFpsNow || 60);
      _chromeState.targetFps = targetFpsNow;
      _chromeState.syncMode = syncModeNow;
      _chromeState.mode = drivingNow ? "drive" : onFootNow ? "character" : camCtrl.getMode();
      if (drivingNow && activeTel) {
        _chromeState.neighborhood = activeTel.neighborhood || "";
        _chromeState.viaductName = activeTel.onElevatedDeck || activeTel.onTunnel ? activeTel.streetName || "" : "";
        _chromeState.onElevatedDeck = Boolean(activeTel.onElevatedDeck);
        _chromeState.elevationAboveGround = activeTel.elevationAboveGround || 0;
      } else {
        _chromeState.neighborhood = _radarState.neighborhood;
        _chromeState.viaductName = "";
        _chromeState.onElevatedDeck = false;
        _chromeState.elevationAboveGround = 0;
      }
      minimalChrome.update(_chromeState);
      if (gtaSmartphone && gpState) {
        gtaSmartphone.update({ hour: currentHour, gameplayState: gpState });
      }
      if (typeof drivingAudio.updateBgmContext === "function") {
        drivingAudio.updateBgmContext(_bgmCtx);
      }
      syncAudioUiIfChanged();

      const displayHzRound = Math.round(framePacer.getDisplayHz());
      const harmDivNow = framePacer.getHarmonicDivisor();
      const drawerSyncKey = `${syncModeNow}:${Math.round(targetFpsNow)}:${displayHzRound}:${harmDivNow}`;
      if (drawerSyncKey !== lastDrawerSyncKey) {
        lastDrawerSyncKey = drawerSyncKey;
        studioDrawer.setState({
          syncMode: syncModeNow,
          targetFps: targetFpsNow,
          displayHz: displayHzRound,
          harmonicDivisor: harmDivNow,
        });
      }

      _telState.lat = gps.lat;
      _telState.lon = gps.lon;
      _telState.altM = camera.position.y;
      _telState.drawCalls = renderer.info.render.calls;
      _telState.triangles = renderer.info.render.triangles;
      studioDrawer.updateTelemetry(_telState);

      _mapPlayerState.x = radarX;
      _mapPlayerState.z = radarZ;
      _mapPlayerState.headingRad = _radarState.headingRad;
      _mapPlayerState.headingConvention = _radarState.headingConvention;
      _mapPlayerState.forwardX = _radarState.forwardX;
      _mapPlayerState.forwardZ = _radarState.forwardZ;
      worldMapModal.setPlayerState(_mapPlayerState);

      if (!drivingNow && camCtrl.getMode() === "taxi" && taxiStatusText) {
        const ti = camCtrl.getTaxiInfo();
        if (!ti.ready) {
          taxiStatusText.textContent = "🚕 正在呼叫曼哈顿中城黄出租车...";
        } else {
          const kmh = Math.max(0, Math.round(ti.speedKmh || 0));
          let stateTag = "实景巡游";
          if (ti.stoppedForRed || ((kmh <= 2 || ti.isBraking) && ti.signalState === "red")) {
            stateTag = "🔴 等红灯";
          } else if (kmh <= 2 || ti.isBraking) {
            stateTag = "减速跟车";
          }
          taxiStatusText.textContent = `🚕 正在乘坐 NYC 黄出租车 · ${kmh} km/h · ${stateTag}`;
        }
      }
      uiTimer = 0;
    }
  }

  animateFnRef = animate;
  if (!isTabHidden && !rafId) {
    rafId = requestAnimationFrame(animate);
  }
}

initApp().catch((err) => {
  console.error(err);
  const el = document.getElementById("loading-status");
  if (el) el.textContent = `加载出错：${err.message}`;
});
