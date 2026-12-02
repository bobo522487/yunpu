import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ImagePlus,
  Lock,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import type { PersonAddressKind, PersonAttributeKind } from '@yunpu/shared';
import {
  createMediaLinkRequest,
  createPersonAddressRequest,
  createPersonAttributeRequest,
  deleteMediaLinkRequest,
  deletePersonAddressRequest,
  deletePersonAttributeRequest,
  fetchPersonDetail,
  fetchPersonMediaLinks,
  projectMediaUrl,
  revealPersonAttributeRequest,
  uploadProjectMediaRequest,
  type PersonAddressDto,
  type PersonAttributeDto,
  type PersonMediaLinkItem,
} from '../api';

const ATTRIBUTE_KIND_LABELS: Record<PersonAttributeKind, string> = {
  id_card: '身份证号',
  passport: '护照号',
  phone: '手机号',
  wechat: '微信号',
  email: '电子邮箱',
  ethnicity: '民族',
  religion: '宗教信仰',
  occupation: '职业',
  education_level: '学历',
  clan_code: '族谱编号',
  custom: '自定义属性',
};

const ADDRESS_KIND_LABELS: Record<PersonAddressKind, string> = {
  ancestral: '祖籍地',
  current: '现居地',
  hukou: '户籍地',
  mailing: '通讯地址',
  work: '工作地址',
  other: '其他地址',
};

const ATTRIBUTE_KIND_OPTIONS = Object.entries(ATTRIBUTE_KIND_LABELS) as Array<
  [PersonAttributeKind, string]
>;
const ADDRESS_KIND_OPTIONS = Object.entries(ADDRESS_KIND_LABELS) as Array<
  [PersonAddressKind, string]
>;

interface PersonExtendedSectionProps {
  projectId: string;
  personId: string;
}

export const PersonExtendedSection: React.FC<PersonExtendedSectionProps> = ({
  projectId,
  personId,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [attributes, setAttributes] = useState<PersonAttributeDto[]>([]);
  const [addresses, setAddresses] = useState<PersonAddressDto[]>([]);
  const [mediaItems, setMediaItems] = useState<PersonMediaLinkItem[]>([]);
  const [revealedValues, setRevealedValues] = useState<Record<string, string>>(
    {},
  );
  const [revealingId, setRevealingId] = useState<string | null>(null);

  // 新增属性表单
  const [addingAttr, setAddingAttr] = useState(false);
  const [attrKind, setAttrKind] = useState<PersonAttributeKind>('occupation');
  const [attrLabel, setAttrLabel] = useState('');
  const [attrValue, setAttrValue] = useState('');
  const [savingAttr, setSavingAttr] = useState(false);

  // 新增地址表单
  const [addingAddr, setAddingAddr] = useState(false);
  const [addrKind, setAddrKind] = useState<PersonAddressKind>('current');
  const [addrPlaceText, setAddrPlaceText] = useState('');
  const [addrStreetLine, setAddrStreetLine] = useState('');
  const [addrIsPrimary, setAddrIsPrimary] = useState(false);
  const [savingAddr, setSavingAddr] = useState(false);

  // 图片上传
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);
    setRevealedValues({});
    setAddingAttr(false);
    setAddingAddr(false);

    Promise.all([
      fetchPersonDetail(projectId, personId),
      fetchPersonMediaLinks(projectId, personId),
    ])
      .then(([detail, media]) => {
        if (cancelled) return;
        setAttributes(detail.person.attributes ?? []);
        setAddresses(detail.person.addresses ?? []);
        setMediaItems(media.items ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setAttributes([]);
        setAddresses([]);
        setMediaItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, personId]);

  const handleToggleReveal = async (attr: PersonAttributeDto) => {
    if (revealedValues[attr.id] !== undefined) {
      setRevealedValues((prev) => {
        const next = { ...prev };
        delete next[attr.id];
        return next;
      });
      return;
    }
    setRevealingId(attr.id);
    setErrorMessage(null);
    try {
      const res = await revealPersonAttributeRequest(
        projectId,
        personId,
        attr.id,
      );
      setRevealedValues((prev) => ({ ...prev, [attr.id]: res.value }));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '无权查看明文或解密失败',
      );
    } finally {
      setRevealingId(null);
    }
  };

  const handleCreateAttribute = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = attrValue.trim();
    if (!trimmed) return;
    setSavingAttr(true);
    setErrorMessage(null);
    try {
      const { attribute } = await createPersonAttributeRequest(
        projectId,
        personId,
        {
          kind: attrKind,
          label: attrLabel.trim() || undefined,
          value: trimmed,
        },
      );
      setAttributes((prev) => [...prev, attribute]);
      setAttrLabel('');
      setAttrValue('');
      setAddingAttr(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '保存属性失败');
    } finally {
      setSavingAttr(false);
    }
  };

  const handleDeleteAttribute = async (attributeId: string) => {
    setErrorMessage(null);
    try {
      await deletePersonAttributeRequest(projectId, personId, attributeId);
      setAttributes((prev) => prev.filter((item) => item.id !== attributeId));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '删除属性失败');
    }
  };

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const placeText = addrPlaceText.trim();
    const street = addrStreetLine.trim();
    if (!placeText && !street) return;
    setSavingAddr(true);
    setErrorMessage(null);
    try {
      const { address } = await createPersonAddressRequest(
        projectId,
        personId,
        {
          kind: addrKind,
          place: placeText
            ? { schemaVersion: 1, kind: 'phrase', originalText: placeText }
            : null,
          streetLine: street || undefined,
          isPrimary: addrIsPrimary,
        },
      );
      setAddresses((prev) =>
        addrIsPrimary
          ? [
              ...prev.map((a) =>
                a.kind === address.kind ? { ...a, isPrimary: false } : a,
              ),
              address,
            ]
          : [...prev, address],
      );
      setAddrPlaceText('');
      setAddrStreetLine('');
      setAddrIsPrimary(false);
      setAddingAddr(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '保存地址失败');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    setErrorMessage(null);
    try {
      await deletePersonAddressRequest(projectId, personId, addressId);
      setAddresses((prev) => prev.filter((item) => item.id !== addressId));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '删除地址失败');
    }
  };

  const handleUploadGalleryImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingMedia(true);
    setErrorMessage(null);
    try {
      const uploaded = await uploadProjectMediaRequest(
        projectId,
        file,
        file.type || 'image/jpeg',
      );
      if (!uploaded.asset) {
        throw new Error('图片资产登记失败');
      }
      const { link } = await createMediaLinkRequest(projectId, {
        assetId: uploaded.asset.id,
        targetType: 'person',
        targetId: personId,
        role: 'gallery',
      });
      setMediaItems((prev) => [...prev, { link, asset: uploaded.asset! }]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '上传图片失败');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleDeleteMediaLink = async (linkId: string) => {
    setErrorMessage(null);
    try {
      await deleteMediaLinkRequest(projectId, linkId);
      setMediaItems((prev) => prev.filter((item) => item.link.id !== linkId));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '移除图片失败');
    }
  };

  const totalCount = attributes.length + addresses.length + mediaItems.length;

  return (
    <section
      data-testid="section-card-extended"
      className="px-5 py-4 border-b border-border/70"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1.5 text-left py-1 rounded text-[14px] font-semibold text-foreground hover:text-primary transition-colors cursor-pointer"
        >
          <span>档案属性、地址与图集</span>
          <span className="text-[12px] font-mono font-medium text-muted-foreground tabular-nums">
            ({totalCount})
          </span>
          {expanded ? (
            <ChevronUp
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md bg-destructive/10 text-destructive px-2.5 py-1.5 text-[12px]"
            >
              {errorMessage}
            </div>
          )}

          {loading ? (
            <p className="text-[12.5px] text-muted-foreground">加载中...</p>
          ) : (
            <>
              {/* 子块 1：扩展属性 */}
              <div data-testid="person-attributes-block">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                    <span>扩展属性</span>
                    <span className="font-mono tabular-nums">
                      ({attributes.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddingAttr((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12.5px] font-semibold text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>{addingAttr ? '取消' : '新增'}</span>
                  </button>
                </div>

                {addingAttr && (
                  <form
                    onSubmit={(e) => void handleCreateAttribute(e)}
                    className="mb-2.5 p-2.5 rounded-lg border border-border bg-[var(--surface-subtle)] space-y-2"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="属性类型"
                        value={attrKind}
                        onChange={(e) =>
                          setAttrKind(e.target.value as PersonAttributeKind)
                        }
                        className="h-8 rounded-md border border-border bg-card px-2 text-[12.5px] text-foreground"
                      >
                        {ATTRIBUTE_KIND_OPTIONS.map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="标签（可选）"
                        value={attrLabel}
                        onChange={(e) => setAttrLabel(e.target.value)}
                        className="h-8 rounded-md border border-border bg-card px-2 text-[12.5px] text-foreground"
                      />
                    </div>
                    <input
                      type="text"
                      required
                      placeholder={
                        attrKind === 'id_card' || attrKind === 'passport'
                          ? '输入证件号（将自动加密并脱敏展示）'
                          : '输入属性值'
                      }
                      value={attrValue}
                      onChange={(e) => setAttrValue(e.target.value)}
                      className="w-full h-8 rounded-md border border-border bg-card px-2 text-[12.5px] text-foreground"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingAttr || !attrValue.trim()}
                        className="px-3 py-1 rounded-md bg-primary text-primary-foreground text-[12px] font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {savingAttr ? '保存中...' : '保存属性'}
                      </button>
                    </div>
                  </form>
                )}

                {attributes.length === 0 ? (
                  <p className="text-[12.5px] text-placeholder py-0.5">
                    暂无扩展属性（可记录身份证号、联系方式、职业等）
                  </p>
                ) : (
                  <div className="space-y-1">
                    {attributes.map((attr) => {
                      const revealed = revealedValues[attr.id];
                      const displayValue = revealed ?? attr.valuePlain ?? '';
                      return (
                        <div
                          key={attr.id}
                          className="group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 -mx-2.5 hover:bg-[var(--surface-hover)] transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                              <span>
                                {attr.label?.trim() ||
                                  ATTRIBUTE_KIND_LABELS[attr.kind]}
                              </span>
                              {attr.visibility === 'editors_only' && (
                                <span
                                  title="仅编辑者可见"
                                  className="inline-flex items-center gap-0.5 text-[11px] text-amber-600 dark:text-amber-400"
                                >
                                  <Lock size={10} aria-hidden="true" />
                                  私密
                                </span>
                              )}
                            </div>
                            <div className="text-[13.5px] font-medium text-foreground break-all tabular-nums">
                              {displayValue}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {attr.isEncrypted && (
                              <button
                                type="button"
                                disabled={revealingId === attr.id}
                                onClick={() => void handleToggleReveal(attr)}
                                title={
                                  revealed !== undefined
                                    ? '隐藏明文'
                                    : '查看明文'
                                }
                                aria-label={
                                  revealed !== undefined
                                    ? '隐藏明文'
                                    : '查看明文'
                                }
                                className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-active)] hover:text-primary transition-colors cursor-pointer"
                              >
                                {revealed !== undefined ? (
                                  <EyeOff size={13} aria-hidden="true" />
                                ) : (
                                  <Eye size={13} aria-hidden="true" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteAttribute(attr.id)}
                              title="删除属性"
                              aria-label="删除属性"
                              className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 子块 2：地址记录 */}
              <div data-testid="person-addresses-block">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                    <span>地址记录</span>
                    <span className="font-mono tabular-nums">
                      ({addresses.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddingAddr((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12.5px] font-semibold text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>{addingAddr ? '取消' : '新增'}</span>
                  </button>
                </div>

                {addingAddr && (
                  <form
                    onSubmit={(e) => void handleCreateAddress(e)}
                    className="mb-2.5 p-2.5 rounded-lg border border-border bg-[var(--surface-subtle)] space-y-2"
                  >
                    <select
                      aria-label="地址类型"
                      value={addrKind}
                      onChange={(e) =>
                        setAddrKind(e.target.value as PersonAddressKind)
                      }
                      className="w-full h-8 rounded-md border border-border bg-card px-2 text-[12.5px] text-foreground"
                    >
                      {ADDRESS_KIND_OPTIONS.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="地区（如：四川省眉山市东坡区）"
                      value={addrPlaceText}
                      onChange={(e) => setAddrPlaceText(e.target.value)}
                      className="w-full h-8 rounded-md border border-border bg-card px-2 text-[12.5px] text-foreground"
                    />
                    <input
                      type="text"
                      placeholder="详细街道/门牌（可选）"
                      value={addrStreetLine}
                      onChange={(e) => setAddrStreetLine(e.target.value)}
                      className="w-full h-8 rounded-md border border-border bg-card px-2 text-[12.5px] text-foreground"
                    />
                    <div className="flex items-center justify-between">
                      <label className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          checked={addrIsPrimary}
                          onChange={(e) => setAddrIsPrimary(e.target.checked)}
                        />
                        <span>设为该类主地址</span>
                      </label>
                      <button
                        type="submit"
                        disabled={
                          savingAddr ||
                          (!addrPlaceText.trim() && !addrStreetLine.trim())
                        }
                        className="px-3 py-1 rounded-md bg-primary text-primary-foreground text-[12px] font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {savingAddr ? '保存中...' : '保存地址'}
                      </button>
                    </div>
                  </form>
                )}

                {addresses.length === 0 ? (
                  <p className="text-[12.5px] text-placeholder py-0.5">
                    暂无地址记录（可记录祖籍地、现居地或墓地地址）
                  </p>
                ) : (
                  <div className="space-y-1">
                    {addresses.map((addr) => {
                      const placeSummary = [
                        addr.place?.originalText,
                        addr.streetLine,
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <div
                          key={addr.id}
                          className="group flex items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 -mx-2.5 hover:bg-[var(--surface-hover)] transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                              <MapPin size={11} aria-hidden="true" />
                              <span>{ADDRESS_KIND_LABELS[addr.kind]}</span>
                              {addr.isPrimary && (
                                <span className="px-1.5 py-0.2 rounded bg-primary/10 text-primary text-[10.5px] font-medium">
                                  主地址
                                </span>
                              )}
                            </div>
                            <div className="text-[13.5px] text-foreground break-words mt-0.5">
                              {placeSummary || '未填写详情'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAddress(addr.id)}
                            title="删除地址"
                            aria-label="删除地址"
                            className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 子块 3：人物图集（纯图片资产挂载） */}
              <div data-testid="person-media-block">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                    <span>人物图集</span>
                    <span className="font-mono tabular-nums">
                      ({mediaItems.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12.5px] font-semibold text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <ImagePlus size={13} aria-hidden="true" />
                    <span>{uploadingMedia ? '上传中...' : '上传图片'}</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => void handleUploadGalleryImage(e)}
                    className="hidden"
                  />
                </div>

                {mediaItems.length === 0 ? (
                  <p className="text-[12.5px] text-placeholder py-0.5">
                    暂无关联图片，支持 PNG/JPEG/WEBP/GIF
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {mediaItems.map(({ link, asset }) => {
                      const fileName =
                        asset.objectKey.split('/').pop() ?? asset.objectKey;
                      const src = projectMediaUrl(projectId, fileName);
                      return (
                        <div
                          key={link.id}
                          className="group relative aspect-square rounded-lg overflow-hidden border border-border bg-[var(--surface-subtle)]"
                        >
                          <img
                            src={src}
                            alt={asset.title || '人物图集图片'}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => void handleDeleteMediaLink(link.id)}
                            title="解除图片关联"
                            aria-label="解除图片关联"
                            className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity cursor-pointer"
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
