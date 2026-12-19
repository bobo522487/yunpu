import React, { useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EDUCATION_LEVEL_OPTIONS } from '@yunpu/shared';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import type { MemberDraft } from './h5CensusForm';

interface H5CensusMemberCardProps {
  title: string;
  subtitle?: string;
  value: MemberDraft;
  onChange: (next: MemberDraft) => void;
  onRemove?: () => void;
  collectIdCard: boolean;
  onUploadAvatar: (dataUrl: string) => Promise<string>;
  defaultExpanded?: boolean;
}

const SEX_OPTIONS: ReadonlyArray<{
  value: MemberDraft['sex'];
  label: string;
}> = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
  { value: 'unknown', label: '未知' },
];

export const H5CensusMemberCard: React.FC<H5CensusMemberCardProps> = ({
  title,
  subtitle,
  value,
  onChange,
  onRemove,
  collectIdCard,
  onUploadAvatar,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const patch = (partial: Partial<MemberDraft>) => {
    onChange({ ...value, ...partial });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error('头像图片不能超过 4MB');
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.readAsDataURL(file);
      });
      const assetId = await onUploadAvatar(dataUrl);
      patch({ avatarMediaId: assetId });
      setPreviewUrl(dataUrl);
      toast.success('头像已上传');
    } catch (err) {
      toast.error(errorMessage(err) || '头像上传失败');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-4 shadow-xs space-y-3.5'>
      <div className='flex items-center justify-between gap-2'>
        <div>
          <h3 className='text-base font-semibold text-[#2b2118]'>{title}</h3>
          {subtitle && (
            <p className='text-xs text-[#7c6652]'>{subtitle}</p>
          )}
        </div>
        {onRemove && (
          <Button
            type='button'
            size='sm'
            variant='ghost'
            className='h-8 px-2 text-xs text-rose-700 hover:bg-rose-50 hover:text-rose-800'
            onClick={onRemove}
          >
            <Trash2 className='mr-1 h-3.5 w-3.5' />
            移除
          </Button>
        )}
      </div>

      {/* 极简必填：姓名 + 性别 */}
      <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
        <div className='space-y-1.5'>
          <Label className='text-sm text-[#3c2d20]'>
            姓名 <span className='text-[#9e2a2b]'>*</span>
          </Label>
          <Input
            value={value.displayName}
            onChange={(e) => patch({ displayName: e.target.value })}
            placeholder='请输入真实姓名'
            className='h-11 text-base bg-[#fcfaf7]'
          />
        </div>

        <div className='space-y-1.5'>
          <Label className='text-sm text-[#3c2d20]'>
            性别 <span className='text-[#9e2a2b]'>*</span>
          </Label>
          <div className='grid grid-cols-3 gap-2'>
            {SEX_OPTIONS.map((opt) => {
              const active = value.sex === opt.value;
              return (
                <button
                  key={opt.value}
                  type='button'
                  onClick={() => patch({ sex: opt.value })}
                  className={`h-11 rounded-xl border text-sm font-medium transition-colors ${
                    active
                      ? 'border-[#8b4513] bg-[#8b4513] text-[#faf6ee]'
                      : 'border-[#8b5e3c]/20 bg-[#fcfaf7] text-[#4a3f35]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 折叠选填区 */}
      <button
        type='button'
        onClick={() => setExpanded((prev) => !prev)}
        className='flex w-full items-center justify-between rounded-xl bg-[#f8f3ea] px-3.5 py-2.5 text-xs font-medium text-[#6b4e3d]'
      >
        <span>补充更多资料（生卒、字辈、住址、传记、头像等，均选填）</span>
        {expanded ? (
          <ChevronUp className='h-4 w-4 shrink-0' />
        ) : (
          <ChevronDown className='h-4 w-4 shrink-0' />
        )}
      </button>

      {expanded && (
        <div className='space-y-3 pt-1'>
          <div className='flex items-center gap-3'>
            <input
              ref={fileInputRef}
              type='file'
              accept='image/*'
              className='hidden'
              onChange={(e) => void handleFileChange(e)}
            />
            {previewUrl ? (
              <img
                src={previewUrl}
                alt='头像预览'
                className='h-14 w-14 rounded-xl border border-[#8b5e3c]/20 object-cover'
              />
            ) : (
              <div className='flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-[#8b5e3c]/30 bg-[#faf6ee] text-xs text-[#7c6652]'>
                {value.avatarMediaId ? '已上传' : '头像'}
              </div>
            )}
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className='h-9 border-[#8b5e3c]/25 text-xs'
            >
              <Camera className='mr-1.5 h-3.5 w-3.5' />
              {uploading ? '上传中...' : value.avatarMediaId ? '更换照片' : '上传头像照片'}
            </Button>
          </div>

          <div className='grid grid-cols-2 gap-3'>
            <div className='space-y-1'>
              <Label className='text-xs text-[#5d4736]'>字辈</Label>
              <Input
                value={value.generationWord}
                onChange={(e) => patch({ generationWord: e.target.value })}
                placeholder='如：德、永'
                className='h-10 bg-[#fcfaf7]'
              />
            </div>
            <div className='space-y-1'>
              <Label className='text-xs text-[#5d4736]'>字 / 号</Label>
              <Input
                value={value.courtesyName}
                onChange={(e) => patch({ courtesyName: e.target.value })}
                placeholder='选填'
                className='h-10 bg-[#fcfaf7]'
              />
            </div>
          </div>

          <div className='flex items-center gap-3'>
            <Label className='text-xs text-[#5d4736]'>在世状态</Label>
            <div className='flex gap-2'>
              <button
                type='button'
                onClick={() => patch({ isLiving: true, deathDate: '' })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  value.isLiving
                    ? 'border-[#8b4513] bg-[#8b4513] text-[#faf6ee]'
                    : 'border-[#8b5e3c]/20 bg-[#fcfaf7] text-[#4a3f35]'
                }`}
              >
                在世
              </button>
              <button
                type='button'
                onClick={() => patch({ isLiving: false })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  !value.isLiving
                    ? 'border-[#8b4513] bg-[#8b4513] text-[#faf6ee]'
                    : 'border-[#8b5e3c]/20 bg-[#fcfaf7] text-[#4a3f35]'
                }`}
              >
                已故
              </button>
            </div>
          </div>

          <div className='grid grid-cols-2 gap-3'>
            <div className='space-y-1'>
              <Label className='text-xs text-[#5d4736]'>出生日期</Label>
              <Input
                value={value.birthDate}
                onChange={(e) => patch({ birthDate: e.target.value })}
                placeholder='如 1988-05-01 或 1988'
                className='h-10 bg-[#fcfaf7]'
              />
            </div>
            {!value.isLiving && (
              <div className='space-y-1'>
                <Label className='text-xs text-[#5d4736]'>逝世日期</Label>
                <Input
                  value={value.deathDate}
                  onChange={(e) => patch({ deathDate: e.target.value })}
                  placeholder='如 2020-10-08'
                  className='h-10 bg-[#fcfaf7]'
                />
              </div>
            )}
          </div>

          <div className='grid grid-cols-2 gap-3'>
            <div className='space-y-1'>
              <Label className='text-xs text-[#5d4736]'>学历</Label>
              <select
                aria-label='学历'
                value={value.education}
                onChange={(e) => patch({ education: e.target.value })}
                className='flex h-10 w-full rounded-md border border-input bg-[#fcfaf7] px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'
              >
                <option value=''>请选择（选填）</option>
                {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div className='space-y-1'>
              <Label className='text-xs text-[#5d4736]'>职业</Label>
              <Input
                value={value.occupation}
                onChange={(e) => patch({ occupation: e.target.value })}
                placeholder='选填'
                className='h-10 bg-[#fcfaf7]'
              />
            </div>
          </div>

          <div className='space-y-1'>
            <Label className='text-xs text-[#5d4736]'>现居地</Label>
            <Input
              value={value.currentResidence}
              onChange={(e) => patch({ currentResidence: e.target.value })}
              placeholder='如：贵州省遵义市桐梓县'
              className='h-10 bg-[#fcfaf7]'
            />
          </div>

          <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
            <div className='space-y-1'>
              <Label className='text-xs text-[#5d4736]'>本人手机号（加密存储）</Label>
              <Input
                value={value.phone}
                onChange={(e) => patch({ phone: e.target.value })}
                placeholder='选填'
                className='h-10 bg-[#fcfaf7]'
              />
            </div>
            {collectIdCard && (
              <div className='space-y-1'>
                <Label className='text-xs text-[#5d4736]'>身份证号（加密存储）</Label>
                <Input
                  value={value.idCard}
                  onChange={(e) => patch({ idCard: e.target.value })}
                  placeholder='选填'
                  className='h-10 bg-[#fcfaf7]'
                />
              </div>
            )}
          </div>

          <div className='space-y-1'>
            <Label className='text-xs text-[#5d4736]'>传记</Label>
            <Textarea
              value={value.biography}
              onChange={(e) => patch({ biography: e.target.value })}
              placeholder='可填写主要经历、安葬地或备注（选填）'
              rows={3}
              className='bg-[#fcfaf7] text-sm'
            />
          </div>
        </div>
      )}
    </div>
  );
};
