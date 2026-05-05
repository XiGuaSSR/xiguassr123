import { IShot } from '../types';

/**
 * 容错读取 JSON：支持去除单行注释 (//)、多行注释 (/* *\/) 以及非法的尾部逗号。
 */
export const parseSanitizedJSON = (fileContent: string): any => {
  const sanitized = fileContent
    .replace(/\/\/.*$/gm, '')          // 去掉单行注释
    .replace(/\/\*[\s\S]*?\*\//g, '')  // 去掉多行注释
    .replace(/,\s*([\]}])/g, '$1');    // 去掉尾部逗号
  return JSON.parse(sanitized);
};

/**
 * 规范化读取到的分镜数据，兼容 Array 和 { shots: [] } 格式
 */
export const normalizeShots = (parsedData: any): IShot[] => {
  let importedShots: IShot[] = [];
  
  const parseItem = (item: any, index: number): IShot => {
    let paths: string[] = [];
    if (Array.isArray(item.imagePaths)) {
      paths = item.imagePaths;
    } else if (item.imagePath) {
      paths = [item.imagePath];
    }
    
    // 支持基础的字符串变量替换 (例如将 {character} 替换到 prompt 中)
    let promptStr = item.prompt || '';
    if (item.characters && Array.isArray(item.characters) && item.characters.length > 0) {
      // 简单地把 {char0} 替换成第一个角色的名字，提升 Schema 表达能力
      item.characters.forEach((charName: string, i: number) => {
        const regex = new RegExp(`\\{char${i}\\}`, 'g');
        promptStr = promptStr.replace(regex, charName);
      });
    }

    const seq = item.sequence || index + 1;
    return {
      uuid: item.uuid || `shot_${String(seq).padStart(3, '0')}`,
      sequence: seq,
      imagePaths: paths,
      characters: Array.isArray(item.characters) ? item.characters : [],
      duration: item.duration || undefined,
      prompt: promptStr,
      status: 'pending'
    };
  };

  if (Array.isArray(parsedData)) {
    importedShots = parsedData.map(parseItem);
  } else if (parsedData.shots && Array.isArray(parsedData.shots)) {
    importedShots = parsedData.shots.map(parseItem);
  }

  return importedShots;
};
