declare module 'jalaali-js' {
  export interface JalCal {
    jy: number;
    jm: number;
    jd: number;
  }
  export function toJalaali(gy: number, gm: number, gd: number): JalCal;
  export function toGregorian(jy: number, jm: number, jd: number): { gy: number; gm: number; gd: number };
  export function jalCal(jy: number, withoutLeap?: boolean): { leap: number; gy: number; march: number };
  export function isLeapJalaaliYear(jy: number): boolean;
  export function jalaaliMonthLength(jy: number, jm: number): number;
  export function isValidJalaaliDate(jy: number, jm: number, jd: number): boolean;
}
