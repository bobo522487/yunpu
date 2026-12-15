/**
 * 亲属称谓计算所需的最小图谱索引（ADR-0077）。
 * Web `LineageGraphIndex` 与本包 `Topology` 均满足该结构约束，两端共用同一套称谓表。
 */
export interface KinshipGraphIndex {
  readonly personById: ReadonlyMap<string, unknown>;
  readonly parentsByChild: ReadonlyMap<string, readonly { parentId: string }[]>;
  readonly childrenByParent: ReadonlyMap<
    string,
    readonly { childId: string }[]
  >;
  readonly spousesByPerson: ReadonlyMap<
    string,
    readonly { spouseId: string }[]
  >;
}

export type KinshipSex = "male" | "female" | "unknown" | "other" | undefined;

export interface KinshipPersonInfo {
  id: string;
  sex?: KinshipSex;
  birthYear?: number | null;
  siblingOrder?: number | null;
}

export interface KinshipResult {
  /** 中文亲属称谓（如 祖父、叔父、堂兄、岳母、长两辈 · 宗亲） */
  title: string;
  /** 是否为精确称谓表命中（false 表示结构化回退描述） */
  isExact: boolean;
  /** 代数差：正数表示对方为长辈，负数表示晚辈，0 表示同辈 */
  generationDelta: number;
  /** 图谱最短跳数 */
  distance: number;
}

type StepKind = "up" | "down" | "spouse";

interface PathStep {
  kind: StepKind;
  fromId: string;
  toId: string;
}

function isMale(p: KinshipPersonInfo | undefined): boolean {
  return p?.sex === "male";
}

function isFemale(p: KinshipPersonInfo | undefined): boolean {
  return p?.sex === "female";
}

/** 判定 target 是否比 ref 年长：先比 birthYear，再比 siblingOrder，无法判定返回 null。 */
function isOlderThan(
  target: KinshipPersonInfo | undefined,
  ref: KinshipPersonInfo | undefined,
): boolean | null {
  if (!target || !ref) return null;
  if (
    typeof target.birthYear === "number" &&
    typeof ref.birthYear === "number" &&
    target.birthYear !== ref.birthYear
  ) {
    return target.birthYear < ref.birthYear;
  }
  if (
    typeof target.siblingOrder === "number" &&
    typeof ref.siblingOrder === "number" &&
    target.siblingOrder !== ref.siblingOrder
  ) {
    return target.siblingOrder < ref.siblingOrder;
  }
  return null;
}

function stepCode(
  step: PathStep,
  personsById: ReadonlyMap<string, KinshipPersonInfo>,
): string {
  const target = personsById.get(step.toId);
  if (step.kind === "up") {
    if (isMale(target)) return "f";
    if (isFemale(target)) return "m";
    return "f";
  }
  if (step.kind === "down") {
    if (isMale(target)) return "s";
    if (isFemale(target)) return "d";
    return "c";
  }
  if (isMale(target)) return "h";
  if (isFemale(target)) return "w";
  return "p";
}

function resolveSeniority(
  older: boolean | null,
  elderLabel: string,
  youngerLabel: string,
  neutralLabel: string,
): string {
  if (older === true) return elderLabel;
  if (older === false) return youngerLabel;
  return neutralLabel;
}

/** 将最短路径步骤映射为中文亲属称谓（未命中返回 null，交由结构化回退）。 */
function mapExactKinshipTitle(
  steps: readonly PathStep[],
  personsById: ReadonlyMap<string, KinshipPersonInfo>,
  selfId: string,
): string | null {
  const codes = steps.map((s) => stepCode(s, personsById));
  const key = codes.join(",");
  const selfPerson = personsById.get(selfId);
  const targetPerson = personsById.get(steps[steps.length - 1].toId);

  // 1 步关系
  if (key === "f") return "父亲";
  if (key === "m") return "母亲";
  if (key === "s") return "儿子";
  if (key === "d") return "女儿";
  if (key === "c") return "子女";
  if (key === "h") return "丈夫";
  if (key === "w") return "妻子";
  if (key === "p") return "配偶";

  // 2 步直系 / 兄弟姐妹 / 姻亲
  if (key === "f,f") return "祖父";
  if (key === "f,m") return "祖母";
  if (key === "m,f") return "外祖父";
  if (key === "m,m") return "外祖母";
  if (key === "s,s") return "孙子";
  if (key === "s,d") return "孙女";
  if (key === "s,c") return "孙辈";
  if (key === "d,s") return "外孙";
  if (key === "d,d") return "外孙女";
  if (key === "d,c") return "外孙辈";
  if (key === "s,w") return "儿媳";
  if (key === "d,h") return "女婿";
  if (key === "w,f") return "岳父";
  if (key === "w,m") return "岳母";
  if (key === "h,f") return "公公";
  if (key === "h,m") return "婆婆";
  if (key === "f,w") return "继母";
  if (key === "m,h") return "继父";

  // 同胞兄弟姐妹
  if (key === "f,s" || key === "m,s") {
    return resolveSeniority(
      isOlderThan(targetPerson, selfPerson),
      "兄长",
      "弟弟",
      "兄弟",
    );
  }
  if (key === "f,d" || key === "m,d") {
    return resolveSeniority(
      isOlderThan(targetPerson, selfPerson),
      "姐姐",
      "妹妹",
      "姐妹",
    );
  }
  if (key === "f,c" || key === "m,c") return "同胞";

  // 3 步：曾祖 / 曾孙 / 叔伯姑舅姨 / 侄甥 / 兄嫂姐夫 / 孙媳孙婿
  if (key === "f,f,f") return "曾祖父";
  if (key === "f,f,w") return "祖母";
  if (key === "m,f,w") return "外祖母";
  if (key === "f,f,m" || key === "f,f,f,w") return "曾祖母";
  if (key === "f,m,f") return "外曾祖父";
  if (key === "f,m,m") return "外曾祖母";
  if (key === "m,f,f") return "外曾祖父";
  if (key === "m,f,m") return "外曾祖母";
  if (key === "s,s,s") return "曾孙";
  if (key === "s,s,d") return "曾孙女";
  if (key === "s,s,w") return "孙媳";
  if (key === "s,d,h") return "孙女婿";

  // 父系叔伯姑
  if (key === "f,f,s" || key === "f,m,s") {
    const father = personsById.get(steps[0].toId);
    return resolveSeniority(
      isOlderThan(targetPerson, father),
      "伯父",
      "叔父",
      "伯叔",
    );
  }
  if (key === "f,f,d" || key === "f,m,d") return "姑母";

  // 母系舅姨
  if (key === "m,f,s" || key === "m,m,s") return "舅父";
  if (key === "m,f,d" || key === "m,m,d") return "姨母";

  // 兄弟姐妹的配偶
  if (key === "f,s,w" || key === "m,s,w") {
    const brother = personsById.get(steps[1].toId);
    return resolveSeniority(
      isOlderThan(brother, selfPerson),
      "嫂子",
      "弟媳",
      "兄嫂/弟媳",
    );
  }
  if (key === "f,d,h" || key === "m,d,h") {
    const sister = personsById.get(steps[1].toId);
    return resolveSeniority(
      isOlderThan(sister, selfPerson),
      "姐夫",
      "妹夫",
      "姐夫/妹夫",
    );
  }

  // 侄子侄女 / 外甥外甥女
  if (key === "f,s,s" || key === "m,s,s") return "侄子";
  if (key === "f,s,d" || key === "m,s,d") return "侄女";
  if (key === "f,d,s" || key === "m,d,s") return "外甥";
  if (key === "f,d,d" || key === "m,d,d") return "外甥女";

  // 配偶的兄弟姐妹
  if (key === "w,f,s" || key === "w,m,s") {
    const wife = personsById.get(steps[0].toId);
    return resolveSeniority(
      isOlderThan(targetPerson, wife),
      "大舅子",
      "小舅子",
      "内兄/内弟",
    );
  }
  if (key === "w,f,d" || key === "w,m,d") {
    const wife = personsById.get(steps[0].toId);
    return resolveSeniority(
      isOlderThan(targetPerson, wife),
      "大姨子",
      "小姨子",
      "姨姐/姨妹",
    );
  }
  if (key === "h,f,s" || key === "h,m,s") {
    const husband = personsById.get(steps[0].toId);
    return resolveSeniority(
      isOlderThan(targetPerson, husband),
      "大伯子",
      "小叔子",
      "伯叔",
    );
  }
  if (key === "h,f,d" || key === "h,m,d") {
    const husband = personsById.get(steps[0].toId);
    return resolveSeniority(
      isOlderThan(targetPerson, husband),
      "大姑子",
      "小姑子",
      "姑姐/姑妹",
    );
  }

  // 4 步：高祖 / 玄孙 / 伯母婶母姑父舅母姨父 / 堂表兄弟姐妹 / 伯叔祖父
  if (key === "f,f,f,f") return "高祖父";
  if (key === "f,f,f,m" || key === "f,f,f,f,w") return "高祖母";
  if (key === "s,s,s,s") return "玄孙";
  if (key === "s,s,s,d") return "玄孙女";

  if (key === "f,f,s,w" || key === "f,m,s,w") {
    const father = personsById.get(steps[0].toId);
    const uncle = personsById.get(steps[2].toId);
    return resolveSeniority(
      isOlderThan(uncle, father),
      "伯母",
      "婶母",
      "伯母/婶母",
    );
  }
  if (key === "f,f,d,h" || key === "f,m,d,h") return "姑父";
  if (key === "m,f,s,w" || key === "m,m,s,w") return "舅母";
  if (key === "m,f,d,h" || key === "m,m,d,h") return "姨父";

  // 堂兄弟姐妹
  if (key === "f,f,s,s" || key === "f,m,s,s") {
    return resolveSeniority(
      isOlderThan(targetPerson, selfPerson),
      "堂兄",
      "堂弟",
      "堂兄弟",
    );
  }
  if (key === "f,f,s,d" || key === "f,m,s,d") {
    return resolveSeniority(
      isOlderThan(targetPerson, selfPerson),
      "堂姐",
      "堂妹",
      "堂姐妹",
    );
  }

  // 表兄弟姐妹
  if (
    key === "f,f,d,s" ||
    key === "f,m,d,s" ||
    key === "m,f,s,s" ||
    key === "m,m,s,s" ||
    key === "m,f,d,s" ||
    key === "m,m,d,s"
  ) {
    return resolveSeniority(
      isOlderThan(targetPerson, selfPerson),
      "表兄",
      "表弟",
      "表兄弟",
    );
  }
  if (
    key === "f,f,d,d" ||
    key === "f,m,d,d" ||
    key === "m,f,s,d" ||
    key === "m,m,s,d" ||
    key === "m,f,d,d" ||
    key === "m,m,d,d"
  ) {
    return resolveSeniority(
      isOlderThan(targetPerson, selfPerson),
      "表姐",
      "表妹",
      "表姐妹",
    );
  }

  // 祖父的兄弟姐妹
  if (key === "f,f,f,s") {
    const grandFather = personsById.get(steps[1].toId);
    return resolveSeniority(
      isOlderThan(targetPerson, grandFather),
      "伯祖父",
      "叔祖父",
      "伯叔祖父",
    );
  }
  if (key === "f,f,f,d") return "姑祖母";

  return null;
}

function formatFallbackTitle(
  generationDelta: number,
  hasAffinal: boolean,
): string {
  const familySide = hasAffinal ? "姻亲" : "宗亲";
  if (generationDelta === 0) return `同辈 · ${familySide}`;
  const abs = Math.abs(generationDelta);
  const cnNums = ["", "一", "两", "三", "四", "五", "六", "七", "八"];
  const genWord = abs < cnNums.length ? cnNums[abs] : String(abs);
  return generationDelta > 0
    ? `长${genWord}辈 · ${familySide}`
    : `晚${genWord}辈 · ${familySide}`;
}

/**
 * 基于当前支系图谱索引计算「targetPersonId 相对于 selfPersonId 的中文亲属称谓」（ADR-0077）。
 * 同一人返回「本人」，图谱不可达（例如不同支系或孤立节点）返回 null。
 */
export function computeKinshipTitle(params: {
  graphIndex: KinshipGraphIndex;
  personsById: ReadonlyMap<string, KinshipPersonInfo>;
  selfPersonId: string;
  targetPersonId: string;
  maxDepth?: number;
}): KinshipResult | null {
  const {
    graphIndex,
    personsById,
    selfPersonId,
    targetPersonId,
    maxDepth = 8,
  } = params;

  if (!selfPersonId || !targetPersonId) return null;
  if (selfPersonId === targetPersonId) {
    return { title: "本人", isExact: true, generationDelta: 0, distance: 0 };
  }
  if (
    !graphIndex.personById.has(selfPersonId) ||
    !graphIndex.personById.has(targetPersonId)
  ) {
    return null;
  }

  const visited = new Set<string>([selfPersonId]);
  const queue: Array<{ personId: string; path: PathStep[] }> = [
    { personId: selfPersonId, path: [] },
  ];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.path.length >= maxDepth) continue;

    const neighbors: PathStep[] = [];

    const parents = graphIndex.parentsByChild.get(current.personId) ?? [];
    for (const edge of parents) {
      neighbors.push({
        kind: "up",
        fromId: current.personId,
        toId: edge.parentId,
      });
    }

    const children = graphIndex.childrenByParent.get(current.personId) ?? [];
    for (const edge of children) {
      neighbors.push({
        kind: "down",
        fromId: current.personId,
        toId: edge.childId,
      });
    }

    const spouses = graphIndex.spousesByPerson.get(current.personId) ?? [];
    for (const edge of spouses) {
      neighbors.push({
        kind: "spouse",
        fromId: current.personId,
        toId: edge.spouseId,
      });
    }

    for (const step of neighbors) {
      if (visited.has(step.toId)) continue;
      const nextPath = [...current.path, step];
      if (step.toId === targetPersonId) {
        let generationDelta = 0;
        let hasAffinal = false;
        for (const s of nextPath) {
          if (s.kind === "up") generationDelta += 1;
          else if (s.kind === "down") generationDelta -= 1;
          else hasAffinal = true;
        }
        const exact = mapExactKinshipTitle(nextPath, personsById, selfPersonId);
        return {
          title: exact ?? formatFallbackTitle(generationDelta, hasAffinal),
          isExact: exact !== null,
          generationDelta,
          distance: nextPath.length,
        };
      }
      visited.add(step.toId);
      queue.push({ personId: step.toId, path: nextPath });
    }
  }

  return null;
}
