/**
 * HTML 生成器 - 主入口文件
 * 负责查找日报、调用统一页面渲染器并写入首页与历史页面
 */

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const config = require('./config');
const dataProcessor = require('./dataProcessor');
const pageRenderer = require('./rendering/pageRenderer');
const fileStore = require('./infrastructure/fileStore');
const { getTargetDate, parseDateArgument } = require('./infrastructure/cli');

function findMarkdownFileByDate(dateStr) {
  const filePath = path.join(config.directories.reports, `daily_${dateStr}.md`);
  return fs.existsSync(filePath) ? filePath : null;
}

function saveHTMLFile(content, outputPath) {
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
  fileStore.writeTextAtomic(outputPath, content);
  console.log('HTML 文件已保存至:', outputPath);
}

function saveHistoryDatesFile() {
  const outputPath = path.join(config.directories.data, 'history_dates.json');
  fileStore.writeTextAtomic(outputPath, `${JSON.stringify(dataProcessor.getAllAvailableDates())}\n`);
  console.log('历史日期清单已保存至:', outputPath);
}

function openInBrowser(filePath) {
  const command = process.platform === 'win32'
    ? `start "" "${filePath}"`
    : process.platform === 'darwin' ? `open "${filePath}"` : `xdg-open "${filePath}"`;
  exec(command, error => {
    if (error) console.warn('无法自动打开浏览器:', error.message);
    else console.log('已在浏览器中打开报告');
  });
}

async function main() {
  console.log('='.repeat(50));
  console.log('GitHub Trending HTML 简报生成器');
  console.log('='.repeat(50));

  try {
    const requestedDate = parseDateArgument();
    const today = getTargetDate();
    console.log(`\n目标日期: ${today}`);

    let markdownFilePath = findMarkdownFileByDate(today);
    if (!markdownFilePath && requestedDate) {
      throw new Error(`指定日期的 Markdown 报告不存在: ${today}`);
    }
    if (!markdownFilePath) {
      console.log(`未找到 ${today} 的 Markdown 文件，查找最新文件...`);
      markdownFilePath = pageRenderer.findLatestMarkdownFile();
    }
    if (!markdownFilePath) throw new Error('未找到任何 Markdown 报告文件');

    const match = path.basename(markdownFilePath).match(/daily_(\d{4}-\d{2}-\d{2})\.md/);
    const reportDate = match ? match[1] : today;
    const repositories = pageRenderer.readRepositoryData(reportDate);
    console.log(`读取 Markdown 文件: ${markdownFilePath}`);

    const reportHTML = pageRenderer.renderMarkdownFile(markdownFilePath, reportDate, {
      repositories,
      generateRanking: true
    });
    const htmlOutputPath = path.join(config.directories.reports, `daily_${reportDate}.html`);
    saveHTMLFile(reportHTML, htmlOutputPath);

    const indexHTML = pageRenderer.renderMarkdownFile(markdownFilePath, reportDate, {
      isIndex: true,
      repositories,
      generateRanking: false
    });
    saveHTMLFile(indexHTML, path.join(config.directories.root, 'index.html'));
    saveHistoryDatesFile();

    if (process.env.CI !== 'true') openInBrowser(htmlOutputPath);
    console.log('\n' + '='.repeat(50));
    console.log('✅ HTML 简报生成成功！');
    console.log('='.repeat(50));
  } catch (error) {
    console.error('\n❌ 生成 HTML 简报时发生错误:', error.message);
    console.error('错误详情:', error.stack);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = {
  generateHTMLTemplate: (htmlContent, dateStr, isIndex = false, repositories = []) =>
    pageRenderer.renderPage(htmlContent, dateStr, { isIndex, repositories }),
  readRepositoryData: pageRenderer.readRepositoryData,
  saveHTMLFile,
  saveHistoryDatesFile,
  getReportScore: pageRenderer.getReportScore,
  main
};
