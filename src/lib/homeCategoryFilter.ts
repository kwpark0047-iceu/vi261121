import type {
  AppLanguage,
  CatalogProject,
  ContentType,
  SearchFilters,
} from '../types/vibeatlas';
import { sortProjects } from './catalogEngine';
import { matchesSingleCategoryOrTag } from './projectTags';

export type HomeCategoryFilterId =
  | 'all'
  | 'ai_agent'
  | 'ai_tool'
  | 'mcp_server'
  | 'web_app'
  | 'mobile_app'
  | 'ai_skill'
  | 'open_source'
  | 'cli_tool'
  | 'workflow'
  | 'template'
  | 'korean_builders';

export type HomeSpotlightMode = 'trending' | 'new' | 'oss';

export interface HomeCategoryFilterOption {
  id: HomeCategoryFilterId;
  contentTypeIcon: ContentType;
  labels: Record<AppLanguage, string>;
}

export const HOME_CATEGORY_FILTERS: ReadonlyArray<HomeCategoryFilterOption> = [
  {
    id: 'all',
    contentTypeIcon: 'web_app',
    labels: {
      ko: '전체',
      en: 'All',
      zh: '全部',
      ja: 'すべて',
    },
  },
  {
    id: 'ai_agent',
    contentTypeIcon: 'ai_agent',
    labels: {
      ko: 'AI 에이전트',
      en: 'Agent',
      zh: 'AI 智能体',
      ja: 'AI エージェント',
    },
  },
  {
    id: 'ai_tool',
    contentTypeIcon: 'ai_tool',
    labels: {
      ko: 'AI 툴',
      en: 'AI Tool',
      zh: 'AI 工具',
      ja: 'AI ツール',
    },
  },
  {
    id: 'mcp_server',
    contentTypeIcon: 'mcp_server',
    labels: {
      ko: 'MCP 서버',
      en: 'MCP Server',
      zh: 'MCP 服务器',
      ja: 'MCP サーバー',
    },
  },
  {
    id: 'web_app',
    contentTypeIcon: 'web_app',
    labels: {
      ko: '웹 앱',
      en: 'Web App',
      zh: 'Web 应用',
      ja: 'Web アプリ',
    },
  },
  {
    id: 'mobile_app',
    contentTypeIcon: 'mobile_app',
    labels: {
      ko: '모바일 앱',
      en: 'Mobile App',
      zh: '移动应用',
      ja: 'モバイルアプリ',
    },
  },
  {
    id: 'ai_skill',
    contentTypeIcon: 'ai_skill',
    labels: {
      ko: 'AI Skills',
      en: 'AI Skills',
      zh: 'AI Skills',
      ja: 'AI Skills',
    },
  },
  {
    id: 'open_source',
    contentTypeIcon: 'open_source',
    labels: {
      ko: '오픈소스',
      en: 'Open Source',
      zh: '开源项目',
      ja: 'オープンソース',
    },
  },
  {
    id: 'cli_tool',
    contentTypeIcon: 'open_source',
    labels: {
      ko: 'CLI 도구',
      en: 'CLI Tool',
      zh: 'CLI 工具',
      ja: 'CLI ツール',
    },
  },
  {
    id: 'workflow',
    contentTypeIcon: 'ai_tool',
    labels: {
      ko: '워크플로우',
      en: 'Workflow',
      zh: '工作流',
      ja: 'ワークフロー',
    },
  },
  {
    id: 'template',
    contentTypeIcon: 'template',
    labels: {
      ko: '템플릿',
      en: 'Templates',
      zh: '模板',
      ja: 'テンプレート',
    },
  },
  {
    id: 'korean_builders',
    contentTypeIcon: 'web_app',
    labels: {
      ko: '한국 메이커',
      en: 'K-Makers',
      zh: '韩国创作者',
      ja: '韓国メイカー',
    },
  },
];

const AI_TOOL_CATEGORY_ALIASES = new Set(['ai tool', 'ai tools', 'ai-tool', 'ai-tools', 'ai_tool']);

export function matchesHomeCategoryFilter(
  project: CatalogProject,
  categoryId: HomeCategoryFilterId
): boolean {
  switch (categoryId) {
    case 'all':
      return true;
    case 'ai_agent':
      return (
        project.contentType === 'ai_agent' ||
        matchesSingleCategoryOrTag(project, 'AI Agent')
      );
    case 'ai_tool':
      return (
        project.contentType === 'ai_tool' ||
        project.categories.some((cat) => AI_TOOL_CATEGORY_ALIASES.has(cat.trim().toLowerCase()))
      );
    case 'mcp_server':
      return (
        project.contentType === 'mcp_server' ||
        matchesSingleCategoryOrTag(project, 'MCP Server')
      );
    case 'web_app':
      return (
        project.contentType === 'web_app' ||
        matchesSingleCategoryOrTag(project, 'Web Tool')
      );
    case 'mobile_app':
      return (
        project.contentType === 'mobile_app' ||
        matchesSingleCategoryOrTag(project, 'Mobile App')
      );
    case 'ai_skill':
      return (
        project.contentType === 'ai_skill' ||
        matchesSingleCategoryOrTag(project, 'AI Skills')
      );
    case 'open_source':
      return (
        project.contentType === 'open_source' ||
        project.pricingModel === 'open_source'
      );
    case 'cli_tool':
      return matchesSingleCategoryOrTag(project, 'CLI Tool');
    case 'workflow':
      return matchesSingleCategoryOrTag(project, 'Workflow');
    case 'template':
      return (
        project.contentType === 'template' ||
        matchesSingleCategoryOrTag(project, 'Templates')
      );
    case 'korean_builders':
      return (
        project.country === 'KR' ||
        matchesSingleCategoryOrTag(project, 'Korean Builders')
      );
    default:
      return true;
  }
}

export function buildHomeSpotlightPool(
  projects: ReadonlyArray<CatalogProject>,
  mode: HomeSpotlightMode,
  engagementTrendingScores?: Map<string, number>
): CatalogProject[] {
  if (mode === 'new') {
    return sortProjects([...projects], 'recently_added', '');
  }
  if (mode === 'oss') {
    const ossOnly = projects.filter(
      (p) => p.pricingModel === 'open_source' || Boolean(p.githubRepo)
    );
    return sortProjects(ossOnly, 'most_starred', '');
  }
  return sortProjects([...projects], 'trending_7d', '', undefined, engagementTrendingScores);
}

export function computeHomeCategoryCounts(
  pool: ReadonlyArray<CatalogProject>
): Record<HomeCategoryFilterId, number> {
  const counts = {} as Record<HomeCategoryFilterId, number>;
  for (const option of HOME_CATEGORY_FILTERS) {
    counts[option.id] =
      option.id === 'all'
        ? pool.length
        : pool.filter((project) => matchesHomeCategoryFilter(project, option.id)).length;
  }
  return counts;
}

export function filterHomeSpotlightProjects(
  pool: ReadonlyArray<CatalogProject>,
  categoryId: HomeCategoryFilterId,
  limit = 6
): { items: CatalogProject[]; totalMatched: number } {
  const matched =
    categoryId === 'all'
      ? [...pool]
      : pool.filter((project) => matchesHomeCategoryFilter(project, categoryId));
  return {
    items: matched.slice(0, Math.max(1, limit)),
    totalMatched: matched.length,
  };
}

export function buildDiscoverPatchForHomeCategory(
  categoryId: HomeCategoryFilterId
): Partial<SearchFilters> {
  switch (categoryId) {
    case 'ai_agent':
      return { type: 'all', category: 'AI Agent', page: 1 };
    case 'ai_tool':
      return { type: 'ai_tool', category: 'all', page: 1 };
    case 'mcp_server':
      return { type: 'all', category: 'MCP Server', page: 1 };
    case 'web_app':
      return { type: 'web_app', category: 'all', page: 1 };
    case 'mobile_app':
      return { type: 'mobile_app', category: 'all', page: 1 };
    case 'ai_skill':
      return { type: 'all', category: 'AI Skills', page: 1 };
    case 'open_source':
      return { type: 'open_source', category: 'all', page: 1 };
    case 'cli_tool':
      return { type: 'all', category: 'CLI Tool', page: 1 };
    case 'workflow':
      return { type: 'all', category: 'Workflow', page: 1 };
    case 'template':
      return { type: 'all', category: 'Templates', page: 1 };
    case 'korean_builders':
      return { country: 'KR', type: 'all', category: 'all', page: 1 };
    case 'all':
    default:
      return { type: 'all', category: 'all', page: 1 };
  }
}
