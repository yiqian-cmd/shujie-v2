import React, { useRef, useState } from 'react';
import { storeImage } from '../db/repo';
import { useApp } from '../state/store';
import { uid } from '../lib/date';
import type { StoredImage } from '../types';

const MAX_DIM = 1600;

async function fileToResizedDataUrl(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('读取图片失败'));
    fr.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('图片解码失败'));
    el.src = dataUrl;
  });
  let { width, height } = img;
  const scale = Math.min(1, MAX_DIM / Math.max(width, height));
  width = Math.round(width * scale);
  height = Math.round(height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl, width: img.width, height: img.height };
  ctx.drawImage(img, 0, 0, width, height);
  const out = canvas.toDataURL('image/jpeg', 0.82);
  return { dataUrl: out, width, height };
}

export function ImageUpload({
  onUploaded,
  label = '拍照/选择图片',
  multiple = true,
  capture,
}: {
  onUploaded: (images: StoredImage[]) => void;
  label?: string;
  multiple?: boolean;
  capture?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { toast, reload } = useApp();
  const [busy, setBusy] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    const uploaded: StoredImage[] = [];
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) {
          toast('warn', `已跳过非图片文件：${file.name}`);
          continue;
        }
        if (file.size > 12 * 1024 * 1024) {
          toast('warn', `图片 ${file.name} 超过 12MB，建议压缩后再上传。`);
          continue;
        }
        try {
          const { dataUrl, width, height } = await fileToResizedDataUrl(file);
          const stored = await storeImage(dataUrl, 'image/jpeg', Math.round((dataUrl.length * 3) / 4), width, height, file.name);
          uploaded.push(stored);
        } catch (e) {
          toast('danger', `图片 ${file.name} 保存失败：${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (uploaded.length) {
        await reload();
        onUploaded(uploaded);
      }
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture={capture ? 'environment' : undefined}
        multiple={multiple}
        style={{ display: 'none' }}
        onChange={(e) => handleFiles(e.target.files)}
        aria-label={label}
      />
      <button type="button" className="btn sm" disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? '正在保存图片…' : label}
      </button>
    </div>
  );
}

export { uid };
