export interface WifiPoint {
  id: string;
  ilce: string;
  ilceId: number;
  mahalle: string;
  adi: string;
  enlem: number;
  boylam: number;
  yol: string;
  kategori: WifiCategory;
  adres: string;
}

export enum WifiCategory {
  AKTARMA = "Aktarma Merkezi",
  PARK = "Park & Rekreasyon",
  SAHIL = "Sahil & İskele",
  METRO = "Metro & Ulaşım İstasyonu",
  KULTUR = "Kültür, Sanat & Kütüphane",
  SOSYAL = "Sosyal Tesis & Hizmet Binaları",
  DIGER = "Diğer Kamusal Alanlar"
}

export interface Statistics {
  totalCount: number;
  byDistrict: { [key: string]: number };
  byCategory: { [key: string]: number };
}
