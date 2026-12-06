import type { AppLanguage, CatalogProject, GitHubRankedRepo } from '../types/vibeatlas';
import {
  needsDescriptionTranslation,
  resolveDisplayedRepoDescription,
} from './repoDescriptionTranslator';

export type LocalizedRepoDescriptionMap = Partial<Record<AppLanguage, string>>;

/**
 * Curated localized descriptions for flagship GitHub repositories so users switching UI languages
 * (ko, en, zh, ja) see natural localized descriptions immediately while live Gemini batch translation
 * resolves additional repositories.
 */
const CURATED_TOP_REPO_DESCRIPTIONS: Record<string, LocalizedRepoDescriptionMap> = {
  'codecrafters-io/build-your-own-x': {
    ko: '좋아하는 기술을 처음부터 직접 다시 만들어 보며 프로그래밍 원리를 마스터하는 가이드 모음입니다.',
    zh: '通过从零开始重新实现你喜爱的经典技术，深入掌握编程原理的实践指南集合。',
    ja: 'お気に入りの技術をゼロから再実装しながらプログラミングの本質を習得できるガイド集です。',
  },
  'sindresorhus/awesome': {
    ko: '개발·디자인·도구 등 다양한 주제의 엄선된 Awesome 리스트 큐레이션 저장소입니다.',
    zh: '涵盖各类编程与技术主题的高质量 Awesome 精选资源列表导航。',
    ja: 'あらゆる開発・技術トピックの厳選された Awesome リストを集約したキュレーション集です。',
  },
  'public-apis/public-apis': {
    ko: '소프트웨어 및 웹 개발에 바로 활용할 수 있는 무료 공개 API 모음집입니다.',
    zh: '汇集各类免费公共 API 的实用索引，方便快速集成到软件与 Web 开发中。',
    ja: 'ソフトウェアや Web 開発に活用できる無料の公開 API をまとめたディレクトリです。',
  },
  'morluto/rea': {
    ko: '앱 동작부터 네이티브 바이너리까지 모든 것을 리버스 엔지니어링하고 재구상하는 툴킷입니다.',
    zh: '从应用行为到底层原生二进制文件，全面开展逆向工程与重构探索的工具集。',
    ja: 'アプリの挙動からネイティブバイナリまでをリバースエンジニアリングし再構築するツールキットです。',
  },
  'freecodecamp/freecodecamp': {
    ko: '수학, 프로그래밍, 컴퓨터 과학을 무료로 배울 수 있는 freeCodeCamp.org의 오픈소스 코드베이스 및 커리큘럼입니다.',
    zh: 'freeCodeCamp.org 的开源代码库与课程体系，免费学习数学、编程与计算机科学。',
    ja: '数学・プログラミング・コンピュータサイエンスを無料で学べる freeCodeCamp.org のオープンソース教材とコードベースです。',
  },
  'ebookfoundation/free-programming-books': {
    ko: '누구나 자유롭게 열람할 수 있는 무료 프로그래밍 서적 및 학습 자료 모음입니다.',
    zh: '免费开放获取的编程书籍与开发者学习资源大全。',
    ja: '誰でも無料で読めるプログラミング書籍と学習リソースのコレクションです。',
  },
  'openclaw/openclaw': {
    ko: 'OS와 플랫폼을 가리지 않고 실제 작업을 수행하는 오픈소스 AI 에이전트 플랫폼입니다.',
    zh: '真正能执行实际任务的跨系统、全平台 AI 智能体工具。',
    ja: 'OS やプラットフォームを問わず実際のタスクを遂行する AI エージェントです。',
  },
  'donnemartin/system-design-primer': {
    ko: '대규모 분산 시스템 설계 방법과 시스템 디자인 면접 대비를 돕는 가이드(Anki 플래시카드 포함)입니다.',
    zh: '系统学习大规模架构设计并准备系统设计面试的经典指南（含 Anki 记忆卡片）。',
    ja: '大規模システム設計とシステムデザイン面接対策を体系的に学べるガイド（Anki カード付き）です。',
  },
  'nilbuild/developer-roadmap': {
    ko: '개발자의 커리어 성장을 돕는 인터랙티브 기술 로드맵과 학습 가이드 모음입니다.',
    zh: '帮助开发者规划技术路线与职业成长的交互式学习路线图与指南。',
    ja: '開発者のキャリア成長を支援するインタラクティブな学習ロードマップとガイド集です。',
  },
  'jwasham/coding-interview-university': {
    ko: '소프트웨어 엔지니어가 되기 위한 체계적인 컴퓨터 과학(CS) 독학 커리큘럼입니다.',
    zh: '通往软件工程师之路的完整计算机科学自学计划与面试准备指南。',
    ja: 'ソフトウェアエンジニアを目指す人のための体系的なコンピュータサイエンス独学プランです。',
  },
  'awesome-selfhosted/awesome-selfhosted': {
    ko: '직접 서버에 구축해 운영할 수 있는 무료·오픈소스 네트워크 서비스 및 웹 앱 목록입니다.',
    zh: '可部署在自有服务器上的免费开源网络服务与自托管 Web 应用精选清单。',
    ja: '自分のサーバーにセルフホストできるフリーソフトウェアの Web アプリ・ネットワークサービス一覧です。',
  },
  'mattpocock/skills': {
    ko: '실무 엔지니어를 위한 검증된 에이전트 Skills 모음(.agents 디렉터리 기반)입니다.',
    zh: '面向实战工程师的智能体 Skills 精选集合（源自 .agents 目录）。',
    ja: '実践的なエンジニア向けのエージェント Skills 集（.agents ディレクトリより公開）です。',
  },
  'vinta/awesome-python': {
    ko: 'Python으로 특정 작업을 구현할 때 가장 적합한 프레임워크·라이브러리를 찾아주는 결정적 큐레이션 목록입니다.',
    zh: 'Python 生态权威资源清单，精准解答“用 Python 做某件事该选哪个工具”。',
    ja: 'Python で目的の機能を実現する際に最適なツールが見つかる定番キュレーションリストです。',
  },
  'obra/superpowers': {
    ko: '실전에서 검증된 에이전트 기반 Skills 프레임워크 및 소프트웨어 개발 방법론입니다.',
    zh: '行之有效的智能体技能（Agentic Skills）框架与软件开发方法论。',
    ja: '実践で機能するエージェント型 Skills フレームワークおよびソフトウェア開発手法です。',
  },
  'affaan-m/ecc': {
    ko: 'Claude Code, Codex, Cursor 등을 위한 에이전트 하네스 성능 최적화 시스템(Skills·메모리·보안·리서치 중심 개발)입니다.',
    zh: '面向 Claude Code、Codex、Cursor 等的智能体引擎性能优化系统，集成 Skills、记忆、安全与研究优先工作流。',
    ja: 'Claude Code・Codex・Cursor 向けのエージェント性能最適化システム（Skills・メモリ・セキュリティ・調査主導開発）です。',
  },
  'deepseek-ai/deepseek-harness': {
    ko: '모든 기능을 플러그인으로 확장할 수 있는 DeepSeek 에이전트 하네스 프레임워크입니다.',
    zh: 'DeepSeek Harness：万物皆可插件化的智能体运行框架。',
    ja: 'すべてをプラグインとして拡張できる DeepSeek Harness フレームワークです。',
  },
  'practical-tutorials/project-based-learning': {
    ko: '직접 프로젝트를 완성하며 배우는 언어별 실전 튜토리얼 큐레이션 목록입니다.',
    zh: '按编程语言分类的实战型项目制编程教程精选清单。',
    ja: '実践的なプロジェクトを作りながら学べるチュートリアル厳選リストです。',
  },
  '996icu/996.icu': {
    ko: '개발자의 과로 문화에 경종을 울리고 건강한 개발 문화를 공유하기 위해 만들어진 저장소입니다.',
    zh: '关注程序员工作强度与健康职场文化、记录行业声援的开源倡议仓库。',
    ja: '開発者の過重労働問題への連帯と健全な開発文化を問いかけるリポジトリです。',
  },
  'nousresearch/hermes-agent': {
    ko: '사용자와 함께 학습하며 성장하는 NousResearch의 오픈소스 AI 에이전트입니다.',
    zh: '随着你的使用不断演进与成长的智能体项目。',
    ja: 'ユーザーと共に学び成長する AI エージェントです。',
  },
  'trimstray/the-book-of-secret-knowledge': {
    ko: '엔지니어를 위한 유용한 리스트, 매뉴얼, 치트시트, CLI·웹 도구 및 해킹 팁 모음집입니다.',
    zh: '面向开发者与运维工程师的实用手册、速查表、CLI/Web 工具与技术技巧百科。',
    ja: 'エンジニア向けの厳選マニュアル、チートシート、CLI/Web ツール、実践ノウハウ集です。',
  },
  'torvalds/linux': {
    ko: 'Linux 운영체제 커널 공식 소스 트리입니다.',
    zh: 'Linux 操作系统内核官方源代码树。',
    ja: 'Linux カーネルの公式ソースツリーです。',
  },
  'react/react': {
    ko: '웹 및 네이티브 사용자 인터페이스를 구축하기 위한 선언형 UI 라이브러리입니다.',
    zh: '用于构建 Web 与原生用户界面的开源 UI 库。',
    ja: 'Web およびネイティブのユーザーインターフェースを構築するためのライブラリです。',
  },
  'facebook/react': {
    ko: '웹 및 네이티브 사용자 인터페이스를 구축하기 위한 선언형 UI 라이브러리입니다.',
    zh: '用于构建 Web 与原生用户界面的开源 UI 库。',
    ja: 'Web およびネイティブのユーザーインターフェースを構築するためのライブラリです。',
  },
  'multica-ai/andrej-karpathy-skills': {
    ko: 'Andrej Karpathy의 LLM 코딩 주의사항 관찰을 바탕으로 Claude Code 동작을 개선하는 단일 CLAUDE.md 가이드입니다.',
    zh: '基于 Andrej Karpathy 对大模型编程常见陷阱的洞察，用于优化 Claude Code 行为的单文件 CLAUDE.md 指南。',
    ja: 'Andrej Karpathy 氏による LLM コーディングの落とし穴の知見に基づき Claude Code の振る舞いを改善する CLAUDE.md ファイルです。',
  },
  'anomalyco/opencode': {
    ko: '터미널과 개발 워크플로우를 위한 오픈소스 AI 코딩 에이전트입니다.',
    zh: '开源 AI 编程智能体（OpenCode）。',
    ja: 'オープンソースの AI コーディングエージェントです。',
  },
  'thealgorithms/python': {
    ko: 'Python으로 구현된 모든 자료구조 및 알고리즘 학습용 오픈소스 저장소입니다.',
    zh: '使用 Python 实现的所有经典算法与数据结构集合。',
    ja: 'Python で実装されたあらゆるアルゴリズムの学習用コレクションです。',
  },
  'firecrawl/firecrawl': {
    ko: 'AI 에이전트가 웹 콘텐츠를 구조화된 데이터로 수집·활용할 수 있게 연결하는 오픈소스 지식 인프라입니다.',
    zh: '为 AI 智能体提供网页抓取与结构化知识接入能力的基础设施。',
    ja: 'AI エージェントに Web 知識を構造化して接続するためのナレッジインフラストラクチャです。',
  },
  'yt-dlp/yt-dlp': {
    ko: '다양한 사이트와 포맷을 지원하는 고기능 커맨드라인 오디오·비디오 다운로더입니다.',
    zh: '功能丰富的命令行音视频下载工具。',
    ja: '高機能なコマンドライン音声・動画ダウンローダーです。',
  },
  'n8n-io/n8n': {
    ko: '네이티브 AI 기능과 400개 이상의 연동을 지원하는 Fair-code 워크플로우 자동화 플랫폼(비주얼 빌더·코드 겸용)입니다.',
    zh: '具备原生 AI 能力的 Fair-code 工作流自动化平台，支持可视化编排与自定义代码及 400+ 集成。',
    ja: 'ネイティブ AI 機能と 400 以上の連携を備えた Fair-code ワークフロー自動化プラットフォームです。',
  },
  'ossu/computer-science': {
    ko: '컴퓨터 과학을 무료로 독학할 수 있도록 체계화한 오픈소스 대학 커리큘럼 로드맵입니다.',
    zh: '免费自学计算机科学完整课程体系的开源学习路径。',
    ja: 'コンピュータサイエンスを無料で独学できるオープンソースの学習カリキュラムです。',
  },
  'vuejs/vue': {
    ko: '점진적 웹 UI 프레임워크 Vue 2 공식 저장소입니다 (Vue 3는 vuejs/core 참고).',
    zh: 'Vue 2 渐进式前端框架仓库（Vue 3 请访问 vuejs/core）。',
    ja: 'Vue 2 の公式リポジトリです（Vue 3 は vuejs/core を参照）。',
  },
  'modelcontextprotocol/servers': {
    ko: '파일시스템, Git, PostgreSQL 등 외부 도구를 AI 에이전트에 안전하게 연결하는 공식 MCP 참조 서버 모음입니다.',
    zh: 'Model Context Protocol 官方参考服务器集合，为 AI 智能体安全接入文件系统、Git、数据库等工具。',
    ja: 'ファイルシステム、Git、PostgreSQL などを AI エージェントへ安全に接続する公式 MCP リファレンスサーバー集です。',
  },
  'cline/cline': {
    ko: 'IDE 안에서 터미널·파일 편집·브라우저를 자율적으로 제어하는 오픈소스 자율 코딩 에이전트입니다.',
    zh: '在 IDE 内自主控制终端、文件编辑与浏览器的开源自主编程智能体。',
    ja: 'IDE 内でターミナル・ファイル編集・ブラウザを自律操作するオープンソースのコーディングエージェントです。',
  },
  'browser-use/browser-use': {
    ko: 'AI 에이전트가 실제 웹 브라우저를 이해하고 조작해 웹 작업을 자동화할 수 있게 해주는 파이썬 라이브러리입니다.',
    zh: '让 AI 智能体能够访问并操控真实网站浏览器的开源浏览器自动化框架。',
    ja: 'AI エージェントが実際の Web ブラウザを操作して自動化を行えるようにするオープンソースツールです。',
  },
  'vercel/ai': {
    ko: 'Next.js, React, Vue 등에서 AI 스트리밍 UI와 도구 호출을 손쉽게 구현하는 TypeScript AI SDK입니다.',
    zh: '用于构建流式 AI 应用与工具调用界面的 TypeScript AI Toolkit（Vercel AI SDK）。',
    ja: 'React・Next.js などでストリーミング AI UI とツール呼び出しを構築するための TypeScript AI SDK です。',
  },
  'supabase/supabase': {
    ko: 'PostgreSQL 데이터베이스, 인증, 실시간 구독, 스토리지를 통합 제공하는 오픈소스 Firebase 대안 플랫폼입니다.',
    zh: '基于 PostgreSQL 的开源后端即服务平台，提供数据库、鉴权、实时订阅与存储能力。',
    ja: 'PostgreSQL ベースの認証・リアルタイム機能・ストレージを備えたオープンソースの Firebase 代替プラットフォームです。',
  },
  'langgenius/dify': {
    ko: '비주얼 워크플로우·RAG 파이프라인·모델 관리를 통합 제공하는 오픈소스 LLM 앱 개발 플랫폼입니다.',
    zh: '融合可视化 AI 工作流、RAG 检索增强与模型管理的开源 LLM 应用开发平台。',
    ja: 'ビジュアルワークフロー・RAG パイプライン・モデル管理を統合したオープンソース LLM アプリ開発基盤です。',
  },
};

export interface EffectiveRepoDescriptionResolution {
  text: string;
  isTranslated: boolean;
  hasTranslation: boolean;
  sourceKind: 'live_translation' | 'catalog_localized' | 'curated_localized' | 'original';
}

/**
 * Resolves the repository description to display in `targetLanguage` (ko | en | zh | ja),
 * honoring explicit live translations, W-Vibe catalog localized copy, and curated flagship translations.
 */
export function resolveEffectiveRepoDescription(params: {
  repo: Pick<GitHubRankedRepo, 'id' | 'fullName' | 'description'>;
  targetLanguage: AppLanguage;
  translationsMap?: Readonly<Record<number, string>>;
  matchedProject?: CatalogProject | null;
  showOriginal?: boolean;
}): EffectiveRepoDescriptionResolution {
  const { repo, targetLanguage, translationsMap, matchedProject, showOriginal } = params;
  const original = repo.description || '';

  const liveTranslated = translationsMap?.[repo.id]?.trim() || '';
  if (liveTranslated && liveTranslated !== original.trim()) {
    const displayed = resolveDisplayedRepoDescription({
      repoId: repo.id,
      originalDescription: original,
      targetLanguage,
      translationsMap,
      showOriginal,
    });
    return {
      ...displayed,
      sourceKind: displayed.isTranslated ? 'live_translation' : 'original',
    };
  }

  const shouldTranslate = Boolean(original) && needsDescriptionTranslation(original, targetLanguage);

  if (shouldTranslate && matchedProject) {
    const catalogLocalized =
      targetLanguage === 'ko'
        ? (matchedProject.taglineKo || matchedProject.descriptionKo || '').trim()
        : targetLanguage === 'en'
          ? (matchedProject.tagline || matchedProject.description || '').trim()
          : '';
    if (catalogLocalized && catalogLocalized !== original.trim()) {
      if (showOriginal) {
        return {
          text: original,
          isTranslated: false,
          hasTranslation: true,
          sourceKind: 'original',
        };
      }
      return {
        text: catalogLocalized,
        isTranslated: true,
        hasTranslation: true,
        sourceKind: 'catalog_localized',
      };
    }
  }

  if (shouldTranslate) {
    const curatedEntry = CURATED_TOP_REPO_DESCRIPTIONS[repo.fullName.trim().toLowerCase()];
    const curatedText = curatedEntry?.[targetLanguage]?.trim() || '';
    if (curatedText && curatedText !== original.trim()) {
      if (showOriginal) {
        return {
          text: original,
          isTranslated: false,
          hasTranslation: true,
          sourceKind: 'original',
        };
      }
      return {
        text: curatedText,
        isTranslated: true,
        hasTranslation: true,
        sourceKind: 'curated_localized',
      };
    }
  }

  return {
    text: original,
    isTranslated: false,
    hasTranslation: false,
    sourceKind: 'original',
  };
}

export function hasStaticLocalizedRepoDescription(params: {
  repo: Pick<GitHubRankedRepo, 'fullName' | 'description'>;
  targetLanguage: AppLanguage;
  matchedProject?: CatalogProject | null;
}): boolean {
  const resolved = resolveEffectiveRepoDescription({
    repo: { id: 0, ...params.repo },
    targetLanguage: params.targetLanguage,
    matchedProject: params.matchedProject,
  });
  return resolved.hasTranslation;
}
