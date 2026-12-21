import type { KnowledgeNode, KnowledgePart, SyllabusInfo } from '../types';
import { uid } from '../lib/date';

// 初始化分类：仅为项目内置示例，不是官方考纲。所有节点默认标注“待核对”。
export const DEFAULT_SYLLABUS: SyllabusInfo = {
  version: '初始化分类（未核验）',
  source: '项目内置章节示例；未引用官方考纲文件',
  status: 'pending',
};

export const KNOWLEDGE_PARTS: KnowledgePart[] = [
  { id: 'gaoshu', title: '高等数学', order: 1 },
  { id: 'xiandai', title: '线性代数', order: 2 },
  { id: 'gailv', title: '概率论与数理统计', order: 3 },
];

interface SeedTopic {
  id: string;
  title: string;
  concepts?: string;
  conditions?: string;
}

interface SeedChapter {
  id: string;
  partId: string;
  title: string;
  topics: SeedTopic[];
}

export const KNOWLEDGE_CHAPTERS: SeedChapter[] = [
  {
    id: 'gs-limits',
    partId: 'gaoshu',
    title: '函数、极限与连续',
    topics: [
      { id: 'gs-limits-function', title: '函数概念与性质', concepts: '函数的定义域、值域、复合函数、反函数、初等函数；有界性、单调性、奇偶性、周期性。' },
      { id: 'gs-limits-limit', title: '极限计算', concepts: '数列极限与函数极限的定义；两个重要极限；等价无穷小；洛必达法则；泰勒公式求极限。', conditions: '洛必达法则要求 0/0 或 ∞/∞ 型且满足可导条件；等价无穷小替换只能在乘除因子中直接使用（加减需谨慎）。' },
      { id: 'gs-limits-continuity', title: '连续与间断', concepts: '连续性定义、间断点分类、闭区间上连续函数的性质（有界性、最值定理、介值定理、零点定理）。' },
    ],
  },
  {
    id: 'gs-diff',
    partId: 'gaoshu',
    title: '一元微分学',
    topics: [
      { id: 'gs-diff-derivative', title: '导数与微分', concepts: '导数定义、几何意义、求导法则、隐函数与参数方程求导、高阶导数。' },
      { id: 'gs-diff-meanvalue', title: '微分中值定理', concepts: '罗尔定理、拉格朗日中值定理、柯西中值定理、泰勒公式；单调性与不等式证明。', conditions: '罗尔定理要求闭区间连续、开区间可导、端点函数值相等；拉格朗日中值定理要求闭区间连续、开区间可导。' },
      { id: 'gs-diff-application', title: '导数应用', concepts: '单调性、极值、最值、凹凸性、拐点、渐近线、曲率。' },
    ],
  },
  {
    id: 'gs-int',
    partId: 'gaoshu',
    title: '一元积分学',
    topics: [
      {
        id: 'gs-int-indefinite',
        title: '不定积分',
        concepts:
          '原函数与不定积分的概念；基本积分表；第一类换元法（凑微分）；第二类换元法（三角代换、根式代换）；分部积分法；有理函数积分；简单无理函数与三角有理式积分。',
        conditions:
          '不定积分结果必须带任意常数 C；换元后要回代原变量；分部积分选取 u、dv 一般遵循“反、对、幂、指、三”优先作 u；三角代换需根据根式形式选择并注明变量范围。',
      },
      { id: 'gs-int-definite', title: '定积分', concepts: '定积分定义与性质、微积分基本定理（牛顿-莱布尼茨公式）、换元法与分部积分、变上限积分函数求导、反常积分。', conditions: '定积分换元需同时更换积分上下限；使用牛顿-莱布尼茨公式要求被积函数在区间上连续（或分段处理）。' },
      { id: 'gs-int-application', title: '定积分应用', concepts: '平面图形面积、旋转体体积、弧长、功与水压力等物理应用。' },
    ],
  },
  {
    id: 'gs-ode',
    partId: 'gaoshu',
    title: '常微分方程',
    topics: [
      { id: 'gs-ode-first', title: '一阶微分方程', concepts: '可分离变量方程、齐次方程、一阶线性方程、伯努利方程、全微分方程。', conditions: '一阶线性方程标准形 y′+P(x)y=Q(x)，通解公式中积分因子为 e^{∫P(x)dx}。' },
      { id: 'gs-ode-second', title: '二阶常系数线性微分方程', concepts: '齐次方程特征方程法；非齐次方程特解设定；线性微分方程解的结构。' },
    ],
  },
  {
    id: 'gs-vector',
    partId: 'gaoshu',
    title: '向量代数与空间解析几何',
    topics: [
      { id: 'gs-vector-vector', title: '向量代数', concepts: '向量的数量积、向量积、混合积；模、方向余弦、夹角。' },
      { id: 'gs-vector-geometry', title: '空间解析几何', concepts: '平面方程、直线方程、曲面与空间曲线、旋转曲面、柱面、二次曲面。' },
    ],
  },
  {
    id: 'gs-multidiff',
    partId: 'gaoshu',
    title: '多元微分学',
    topics: [
      { id: 'gs-multidiff-partial', title: '偏导数与全微分', concepts: '偏导数、全微分、多元复合函数求导、隐函数求导、方向导数与梯度。', conditions: '全微分存在要求偏导数连续（充分条件）；多元复合函数求导注意变量依赖关系。' },
      { id: 'gs-multidiff-extreme', title: '多元函数极值', concepts: '无条件极值（AC−B² 判别法）、条件极值与拉格朗日乘数法、闭区域最值。' },
    ],
  },
  {
    id: 'gs-multiint',
    partId: 'gaoshu',
    title: '重积分',
    topics: [
      { id: 'gs-multiint-double', title: '二重积分', concepts: '直角坐标与极坐标计算、交换积分次序、对称性、二重积分应用。', conditions: '极坐标变换 x=r cosθ, y=r sinθ，面积元为 r dr dθ，不要漏掉 r。' },
      { id: 'gs-multiint-triple', title: '三重积分', concepts: '直角坐标、柱面坐标、球面坐标计算；先一后二、先二后一。' },
    ],
  },
  {
    id: 'gs-lineint',
    partId: 'gaoshu',
    title: '曲线积分与曲面积分',
    topics: [
      { id: 'gs-lineint-line', title: '曲线积分', concepts: '第一类曲线积分、第二类曲线积分、格林公式、路径无关条件。', conditions: '格林公式要求闭曲线取正向且函数在闭区域上有连续一阶偏导数；路径无关要求区域单连通且 ∂Q/∂x=∂P/∂y。' },
      { id: 'gs-lineint-surface', title: '曲面积分', concepts: '第一类曲面积分、第二类曲面积分、高斯公式、斯托克斯公式。' },
    ],
  },
  {
    id: 'gs-series',
    partId: 'gaoshu',
    title: '无穷级数',
    topics: [
      { id: 'gs-series-number', title: '常数项级数', concepts: '级数收敛与发散、正项级数审敛法、交错级数莱布尼茨判别法、绝对收敛与条件收敛。' },
      { id: 'gs-series-power', title: '幂级数', concepts: '收敛半径与收敛区间、幂级数求和、函数展开成幂级数、傅里叶级数。', conditions: '幂级数逐项求导/积分后收敛半径不变，但端点收敛性可能改变。' },
    ],
  },
  {
    id: 'xd-det',
    partId: 'xiandai',
    title: '行列式',
    topics: [{ id: 'xd-det-calc', title: '行列式计算', concepts: '行列式定义、性质、按行（列）展开、范德蒙德行列式、分块矩阵行列式。', conditions: '行列式交换两行变号；某行乘 k 行列式乘 k；分块行列式公式需注意分块位置与可逆条件。' }],
  },
  {
    id: 'xd-matrix',
    partId: 'xiandai',
    title: '矩阵',
    topics: [
      { id: 'xd-matrix-op', title: '矩阵运算', concepts: '矩阵乘法、转置、逆矩阵、伴随矩阵、分块矩阵、初等变换与初等矩阵。', conditions: '矩阵乘法一般不满足交换律；AB=0 不能推出 A=0 或 B=0；A 可逆的等价条件需熟记。' },
      { id: 'xd-matrix-rank', title: '秩与初等变换', concepts: '矩阵的秩、初等变换不改变秩、秩的不等式。' },
    ],
  },
  {
    id: 'xd-vector',
    partId: 'xiandai',
    title: '向量',
    topics: [{ id: 'xd-vector-group', title: '向量组线性相关性', concepts: '线性组合、线性相关与线性无关、极大线性无关组、秩、向量空间。' }],
  },
  {
    id: 'xd-equation',
    partId: 'xiandai',
    title: '线性方程组',
    topics: [{ id: 'xd-equation-solve', title: '方程组解的判定与求解', concepts: '齐次与非齐次线性方程组解的结构、基础解系、通解、克拉默法则。', conditions: '非齐次方程组有解当且仅当 r(A)=r(A|b)；基础解系含 n−r(A) 个向量。' }],
  },
  {
    id: 'xd-eigen',
    partId: 'xiandai',
    title: '特征值与特征向量',
    topics: [
      { id: 'xd-eigen-calc', title: '特征值与特征向量计算', concepts: '特征多项式、特征值与特征向量、矩阵的迹与行列式关系。', conditions: '不同特征值对应的特征向量线性无关；实对称矩阵不同特征值的特征向量正交。' },
      { id: 'xd-eigen-similar', title: '相似对角化', concepts: '矩阵相似、相似对角化的条件、实对称矩阵正交对角化。' },
    ],
  },
  {
    id: 'xd-quadratic',
    partId: 'xiandai',
    title: '二次型',
    topics: [{ id: 'xd-quadratic-standard', title: '二次型化标准形', concepts: '二次型矩阵、配方法与正交变换法、惯性定理、正定二次型判定。' }],
  },
  {
    id: 'gl-event',
    partId: 'gailv',
    title: '随机事件与概率',
    topics: [
      { id: 'gl-event-prob', title: '概率计算', concepts: '古典概型、几何概型、加法公式、减法公式、乘法公式、全概率公式、贝叶斯公式。' },
      { id: 'gl-event-condition', title: '条件概率与独立性', concepts: '条件概率、事件独立性、两两独立与相互独立的区别。' },
    ],
  },
  {
    id: 'gl-randvar',
    partId: 'gailv',
    title: '随机变量及其分布',
    topics: [
      { id: 'gl-randvar-dist', title: '常见分布', concepts: '分布函数、概率密度、0-1 分布、二项分布、泊松分布、均匀分布、指数分布、正态分布。', conditions: '正态分布标准化 Z=(X−μ)/σ ~ N(0,1)；密度函数在定义域上积分为 1。' },
      { id: 'gl-randvar-transform', title: '随机变量函数的分布', concepts: '分布函数法、公式法求连续型随机变量函数的密度。' },
    ],
  },
  {
    id: 'gl-multi',
    partId: 'gailv',
    title: '多维随机变量',
    topics: [
      { id: 'gl-multi-joint', title: '联合分布', concepts: '联合分布函数、联合分布律、联合概率密度、边缘分布、条件分布。' },
      { id: 'gl-multi-indep', title: '独立性与函数分布', concepts: '随机变量独立性、二维均匀分布、二维正态分布、两个随机变量函数的分布（卷积公式）。' },
    ],
  },
  {
    id: 'gl-numeric',
    partId: 'gailv',
    title: '数字特征',
    topics: [
      { id: 'gl-numeric-expect', title: '期望与方差', concepts: '数学期望、方差、标准差、常见分布的期望与方差、期望与方差的性质。', conditions: 'D(X)=E(X²)−[E(X)]²；E(aX+b)=aE(X)+b；D(aX+b)=a²D(X)；独立时 D(X±Y)=D(X)+D(Y)。' },
      { id: 'gl-numeric-cov', title: '协方差与相关系数', concepts: '协方差、相关系数、协方差矩阵、不相关与独立的关系。' },
    ],
  },
  {
    id: 'gl-lln',
    partId: 'gailv',
    title: '大数定律与中心极限定理',
    topics: [{ id: 'gl-lln-clt', title: '中心极限定理', concepts: '切比雪夫不等式、辛钦大数定律、棣莫弗-拉普拉斯定理、列维-林德伯格定理。' }],
  },
  {
    id: 'gl-sample',
    partId: 'gailv',
    title: '样本及抽样分布',
    topics: [{ id: 'gl-sample-dist', title: '抽样分布', concepts: '总体与样本、统计量、χ² 分布、t 分布、F 分布、正态总体样本均值与样本方差的分布。' }],
  },
  {
    id: 'gl-estimate',
    partId: 'gailv',
    title: '参数估计',
    topics: [{ id: 'gl-estimate-mle', title: '矩估计与最大似然估计', concepts: '点估计、矩估计、最大似然估计、估计量的无偏性、有效性、一致性、区间估计。' }],
  },
  {
    id: 'gl-test',
    partId: 'gailv',
    title: '假设检验',
    topics: [{ id: 'gl-test-basic', title: '假设检验基本思想', concepts: '原假设与备择假设、第一类与第二类错误、显著性水平、检验统计量与拒绝域。' }],
  },
];

export function buildKnowledgeSeed(now: number = Date.now()): KnowledgeNode[] {
  const nodes: KnowledgeNode[] = [];
  for (const ch of KNOWLEDGE_CHAPTERS) {
    nodes.push({
      id: ch.id,
      partId: ch.partId,
      title: ch.title,
      order: KNOWLEDGE_CHAPTERS.filter((c) => c.partId === ch.partId).indexOf(ch) + 1,
      status: 'unlearned',
      concepts: '',
      conditions: '',
      note: '',
      nextAction: '',
      syllabus: { ...DEFAULT_SYLLABUS },
      createdAt: now,
      updatedAt: now,
    });
    ch.topics.forEach((t, i) => {
      nodes.push({
        id: t.id,
        partId: ch.partId,
        parentId: ch.id,
        title: t.title,
        order: i + 1,
        status: 'unlearned',
        concepts: t.concepts ?? '',
        conditions: t.conditions ?? '',
        note: '',
        nextAction: '',
        syllabus: { ...DEFAULT_SYLLABUS },
        createdAt: now,
        updatedAt: now,
      });
    });
  }
  return nodes;
}

export function newKnowledgeNode(partId: string, parentId: string | undefined, title: string, order: number): KnowledgeNode {
  const now = Date.now();
  return {
    id: uid('kn'),
    partId,
    parentId,
    title,
    order,
    status: 'unlearned',
    concepts: '',
    conditions: '',
    note: '',
    nextAction: '',
    syllabus: { ...DEFAULT_SYLLABUS },
    custom: true,
    createdAt: now,
    updatedAt: now,
  };
}
