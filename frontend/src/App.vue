<template>
  <div class="app-shell" :data-deploy-scope="deploy.scope">
    <aside class="app-side">
      <h1 class="app-title">环境监测记录</h1>
      <p class="app-prefix" data-testid="deploy-prefix">{{ deploy.prefix }}</p>
      <nav class="nav-list">
        <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" class="nav-item">
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>
    <main class="app-main">
      <!-- 部署环境横幅：明确当前是根旧地址 / 生产新前缀 / 培训前缀及其数据边界 -->
      <div
        v-if="deploy.training"
        class="env-banner env-banner-training"
        data-testid="training-banner"
        data-env="training"
        role="note"
      >
        <strong>培训环境（/training/）</strong>
        <span>本环境使用独立培训台账，登记与标样核查均不会读取或写回 /monitoring/ 生产样品及核查记录。</span>
      </div>
      <div
        v-else-if="deploy.production"
        class="env-banner env-banner-production"
        data-testid="production-banner"
        data-env="production"
        role="note"
      >
        <strong>生产环境 · 样品流转工作台（/monitoring/）</strong>
        <span>与根旧地址共用正式台账，旧台账历史交接、旧登记号与书签均可查回；流转受理结果自动落到标样核查待办。</span>
      </div>
      <div
        v-else
        class="env-banner env-banner-legacy"
        data-testid="legacy-migration-banner"
        data-env="legacy"
        role="note"
      >
        <strong>{{ MIGRATION_POLICY.title }}</strong>
        <span>{{ MIGRATION_POLICY.short }}</span>
        <a
          class="env-banner-link"
          data-testid="goto-monitoring"
          :href="productionTransferUrl()"
        >
          前往 /monitoring/ 生产地址 →
        </a>
      </div>

      <header class="app-head">
        <span class="head-desc">登记流域监测点位与水质分析数据，管理样品流转与超标报警，生成监测月报。</span>
      </header>
      <RouterView :key="$route.path" />
    </main>
  </div>
</template>

<script setup lang="ts">
import { deployContext, productionTransferUrl, MIGRATION_POLICY } from '@/runtime/deploy'

const deploy = deployContext()

if (typeof document !== 'undefined') {
  document.documentElement.dataset.deployScope = deploy.scope
  document.documentElement.dataset.deployPrefix = deploy.prefix
}

const navItems = [{ label: "运营概览", path: "/" }, { label: "监测站点", path: "/station" }, { label: "水质记录", path: "/water" }, { label: "噪声监测", path: "/noise" }, { label: "气体分析", path: "/air" }, { label: "土壤检测", path: "/soil" }, { label: "巡查路径", path: "/patrol" }, { label: "监测设备", path: "/device" }, { label: "分析报告", path: "/lab" }, { label: "现场照片", path: "/photo" }, { label: "流量测定", path: "/flow" }, { label: "浮游生物", path: "/plankton" }, { label: "底泥记录", path: "/sediment" }, { label: "超标报警", path: "/alert" }, { label: "样品流转", path: "/transfer" }, { label: "标样核查", path: "/calibration" }, { label: "监测月报", path: "/monthly" }, { label: "班次交班", path: "/handover" }, { label: "数据审核", path: "/audit" }]
</script>
