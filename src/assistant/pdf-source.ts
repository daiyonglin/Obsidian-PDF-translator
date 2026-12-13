import { View } from 'obsidian';
import type { App, TFile } from 'obsidian';

import type { PdfDocumentProxyLike } from './types';

interface PdfViewLike extends View {
	file?: TFile;
	viewer?: {
		child?: {
			pdfViewer?: {
				pdfDocument?: PdfDocumentProxyLike;
			};
		};
	};
}

/** 取视图关联的 PDF 文件（PDF 视图自身带 file 字段）。 */
export function getPdfViewFile(view: View | null | undefined): TFile | null {
	if (!view || view.getViewType() !== 'pdf') return null;
	const file = (view as PdfViewLike).file;
	return file ?? null;
}

/** 找到当前活跃的 PDF 视图。 */
export function getActivePdfView(app: App): View | null {
	const active = app.workspace.getActiveViewOfType(View);
	if (active?.getViewType() === 'pdf' && getPdfViewFile(active)) return active;
	const candidates = app.workspace
		.getLeavesOfType('pdf')
		.map((leaf) => leaf.view)
		.filter((view) => view.getViewType() === 'pdf' && getPdfViewFile(view));
	const loaded = candidates.find((view) => getPdfDocument(view));
	return loaded ?? candidates[0] ?? null;
}

/** 当前 PDF 视图正在显示的页码。 */
export function getPdfCurrentPage(view: View | null | undefined): number | null {
	if (!view) return null;
	const typed = view as PdfViewLike & {
		viewer?: {
			child?: {
				pdfViewer?: { currentPageNumber?: number };
			};
		};
	};
	const page = typed.viewer?.child?.pdfViewer?.currentPageNumber;
	return typeof page === 'number' && page > 0 ? page : null;
}

/** 找到指定文件对应的已加载 PDF 视图。 */
export function findPdfViewForFile(app: App, file: TFile): View | null {
	for (const leaf of app.workspace.getLeavesOfType('pdf')) {
		const view = leaf.view;
		if (view.getViewType() !== 'pdf') continue;
		const viewFile = (view as PdfViewLike).file;
		if (viewFile?.path === file.path) return view;
	}
	return null;
}

/** 读取 Obsidian PDF 视图内部暴露的 PDF.js 文档对象（非公开 API，需特性检测）。 */
export function getPdfDocument(view: View | null | undefined): PdfDocumentProxyLike | null {
	if (!view) return null;
	const typed = view as PdfViewLike;
	const documentProxy = typed.viewer?.child?.pdfViewer?.pdfDocument;
	if (!documentProxy || typeof documentProxy.getPage !== 'function') return null;
	if (typeof documentProxy.numPages !== 'number' || documentProxy.numPages <= 0) return null;
	return documentProxy;
}

/** 等待 PDF 文档对象加载完成。 */
export async function waitForPdfDocument(
	view: View,
	timeoutMs = 8000,
): Promise<PdfDocumentProxyLike | null> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const documentProxy = getPdfDocument(view);
		if (documentProxy) return documentProxy;
		await new Promise((resolve) => window.setTimeout(resolve, 200));
	}
	return null;
}
