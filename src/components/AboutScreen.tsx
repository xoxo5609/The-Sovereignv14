import { APP_VERSION, argbToCss } from '../engine/prefs';
import { withAlpha } from '../engine/fx';
import { Sfx, SfxId } from '../engine/sfx';
import { LogoCanvas, PartnerMarkCanvas } from './PartnerLogoMark';

function SectionTitle({ text, accent }: { text: string; accent: number }) {
  return (
    <div className="flex items-center gap-2.5 pt-4.5 pb-2 px-1">
      <div
        className="w-1 h-[18px] rounded-sm"
        style={{
          background: argbToCss(accent),
          boxShadow: `0 0 8px ${argbToCss(withAlpha(accent, 160))}`,
        }}
      />
      <h3
        className="text-[14px] font-bold tracking-[0.08em]"
        style={{
          color: argbToCss(accent),
          textShadow: `0 0 8px ${argbToCss(withAlpha(accent, 160))}`,
        }}
      >
        {text}
      </h3>
    </div>
  );
}

function Card({ accent, children }: { accent: number; children: React.ReactNode }) {
  return (
    <div
      className="rounded-[14px] border px-4 py-3"
      style={{
        background: 'linear-gradient(180deg, #182022 0%, #080C0D 100%)',
        borderColor: argbToCss(withAlpha(accent, 120)),
      }}
    >
      {children}
    </div>
  );
}

function KvRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start py-[3px] text-[13px]">
      <span className="w-[96px] shrink-0 text-[#8E999B]">{k}</span>
      <span className="flex-1 text-white">{v}</span>
    </div>
  );
}

export function AboutScreen({ accent, onBack }: { accent: number; onBack: () => void }) {
  return (
    <div className="relative z-10 w-full h-full flex flex-col">
      {/* Header */}
      <div
        className="w-full max-w-[660px] mx-auto flex items-center px-3 pb-1.5"
        style={{ paddingTop: 'calc(var(--sat) + 0.625rem)' }}
      >
        <button
          type="button"
          onClick={() => {
            Sfx.play(SfxId.CLICK);
            onBack();
          }}
          style={{
            background: 'linear-gradient(180deg, #20292B 0%, #0A0E0F 100%)',
            borderColor: argbToCss(accent),
          }}
          className="h-[40px] px-3.5 rounded-[12px] border text-[14px] font-bold text-white transition-all hover:brightness-110 active:scale-95 cursor-pointer whitespace-nowrap"
        >
          ‹  กลับ
        </button>
        <h2
          className="flex-1 text-center text-[20px] font-black tracking-[0.06em] text-white"
          style={{ textShadow: `0 0 10px ${argbToCss(accent)}` }}
        >
          เกี่ยวกับแอพ
        </h2>
        <div className="w-[70px]" />
      </div>

      {/* Scroll Body */}
      <div className="flex-1 overflow-y-auto px-4" style={{ paddingBottom: 'calc(var(--sab) + 2rem)' }}>
        <div className="w-full max-w-[660px] mx-auto">
          <LogoCanvas accent={accent} height={170} />

          <h1
            className="font-display text-[24px] font-black tracking-[0.14em] text-white text-center"
            style={{ textShadow: `0 0 12px ${argbToCss(accent)}` }}
          >
            THE SOVEREIGN
          </h1>
          <p className="text-[12px] font-mono-num text-[#B9C4C7] text-center py-1">
            เวอร์ชัน {APP_VERSION}  •  รุ่นทดลอง (Beta)
          </p>

          <SectionTitle text="เกี่ยวกับเกม" accent={accent} />
          <Card accent={accent}>
            <p className="text-[13.5px] text-white leading-relaxed">
              เกมหมากรุกสไตล์ไซไฟนีออน บนกระดาน 2.5D ตัวหมากแกะสลัก 4 สี พร้อมแอนิเมชั่นและเอฟเฟกต์แสง
              เล่น 2 คนในเครื่องเดียวหรือเล่นกับบอทออฟไลน์ 3 ระดับ เกมนี้ไม่มีระบบรุกและกินคิงแล้วชนะทันที
              เลือกธีมและสีตัวหมากได้จากหน้าตั้งค่า
            </p>
          </Card>

          <SectionTitle text={`มีอะไรใหม่ในรุ่น ${APP_VERSION}`} accent={accent} />
          <Card accent={accent}>
            <div className="text-[13px] text-white space-y-1.5 leading-relaxed">
              <p>
                • เอฟเฟคหมากสกินใหม่ในโหมดกติกาเดิม: เบี้ยมีเส้นแสงและแสงพุ่งตอนเลื่อนขั้น,
                เรือทิ้งรอยแสงบนช่องที่ผ่าน, ม้ามีประกายไฟฟ้า, บิชอปมีลำแสงเฉียงและประกายกากบาท,
                ควีนมีวงแหวนพลังงาน 3 ชั้น
              </p>
              <p>
                • คิงมีมงกุฎนีออนลอยเหนือหัว และเมื่อโดนกินจะเกิด Shockwave
                แล้วหมากทั้งกระดานสลายเป็นผุยผงก่อนขึ้น GAME OVER
              </p>
              <p>
                • เอฟเฟคชุดนี้ปิดได้ด้วยสวิตช์ &quot;ประกายและเศษอนุภาค&quot; ในตั้งค่า
                และไม่มีในโหมดหมากรุกสากล
              </p>
              <p>• รายงานหลังเกม (Match Report): สถิติเวลาคิด กราฟต่อตา และเปรียบเทียบย้อนหลัง</p>
            </div>
          </Card>

          <SectionTitle text="ผู้พัฒนาและผู้ร่วมสร้าง" accent={accent} />
          <Card accent={accent}>
            <div className="flex items-center gap-3 py-1.5">
              <PartnerMarkCanvas mark="TUM" width={82} height={54} />
              <div>
                <div className="text-[14px] font-bold text-white">เจ้าของโปรเจกต์ • ผู้สร้าง</div>
                <div className="text-[12px] text-[#B9C4C7] mt-0.5">
                  กำหนดแนวคิดและทิศทางของเกม ออกแบบหน้าจอ และทดสอบ
                </div>
              </div>
            </div>
            <div className="h-px bg-white/15 my-2" />
            <div className="flex items-center gap-3 py-1.5">
              <PartnerMarkCanvas mark="CLAUDE" width={82} height={54} />
              <div>
                <div className="text-[14px] font-bold text-white">ผู้ช่วยพัฒนา</div>
                <div className="text-[12px] text-[#B9C4C7] mt-0.5">
                  ช่วยเขียนโค้ด ระบบกราฟิก และแอนิเมชั่น
                </div>
              </div>
            </div>
            <div className="h-px bg-white/15 my-2" />
            <div className="flex items-center gap-3 py-1.5">
              <PartnerMarkCanvas mark="AISTUDIO" width={82} height={54} />
              <div>
                <div className="text-[14px] font-bold text-white">Google AI Studio • ผู้ช่วยพัฒนาระบบ</div>
                <div className="text-[12px] text-[#B9C4C7] mt-0.5">
                  ช่วยพัฒนาระบบกราฟิก 3 มิติ ชุดตัวหมาก และระบบเสียง
                </div>
              </div>
            </div>
            <div className="h-px bg-white/15 my-2" />
            <div className="flex items-center gap-3 py-1.5">
              <PartnerMarkCanvas mark="GITHUB" width={82} height={54} />
              <div>
                <div className="text-[14px] font-bold text-white">ที่เก็บโค้ดและ build</div>
                <div className="text-[12px] text-[#B9C4C7] mt-0.5">
                  เก็บซอร์สโค้ดต้นฉบับและประวัติการพัฒนาของเกม
                </div>
              </div>
            </div>
          </Card>

          <SectionTitle text="เครดิตเสียง / ทรัพย์สินโอเพนซอร์ส" accent={accent} />
          <Card accent={accent}>
            <div className="text-[12.5px] text-white space-y-2 leading-relaxed">
              <p className="text-[#B9C4C7]">
                ไฟล์เสียงทั้งหมดจัดเก็บแบบออฟไลน์ภายในแอป (public/assets/audio/) และใช้ภายใต้สัญญาอนุญาตโอเพนซอร์ส:
              </p>
              <div className="space-y-1">
                <p>• <span className="font-bold">Kenney</span> (Interface, Impact, UI, Casino, Digital, Sci-Fi, Music Jingles) — <span className="text-[#9EE6B8]">CC0 1.0 Public Domain</span></p>
                <p>• <span className="font-bold">artisticdude</span> (RPG Sound Pack) — <span className="text-[#9EE6B8]">CC0 1.0 Public Domain</span></p>
                <p>• <span className="font-bold">Augmentality / Brandon Morris</span> (Spell Sounds) — <span className="text-[#9EE6B8]">CC0 1.0</span></p>
                <p>• <span className="font-bold">leohpaz</span> (8 Magic Attacks) — <span className="text-[#FDE68A]">CC-BY 4.0</span></p>
                <p>• <span className="font-bold">ViRiX / David McKee</span> (Magic SFX Preview Pack) — <span className="text-[#FDE68A]">CC-BY 3.0</span></p>
              </div>
            </div>
          </Card>

          <SectionTitle text="เล่นผ่านบลูทูธ (Nearby Connections)" accent={accent} />
          <Card accent={accent}>
            <div className="text-[13px] text-white space-y-1.5 leading-relaxed">
              <p>
                • ใช้ <span className="font-bold">Google Nearby Connections API</span> เพื่อเชื่อมต่อแบบ 1 ต่อ 1 ระหว่างโทรศัพท์ 2 เครื่องแบบออฟไลน์ 100% โดยไม่ผ่านเซิร์ฟเวอร์กลางและไม่ใช้อินเทอร์เน็ต
              </p>
              <p>
                • สิทธิ์ที่แอปขอ (<span className="font-bold">บลูทูธ / อุปกรณ์ใกล้เคียง</span> และ <span className="font-bold">ตำแหน่งที่ตั้ง</span> สำหรับ Android 11 ลงมา) ใช้สำหรับค้นหาและจับคู่เครื่องเพื่อนรอบข้างเท่านั้น ไม่มีการเก็บหรือส่งข้อมูลตำแหน่งออกนอกเครื่อง
              </p>
            </div>
          </Card>

          <SectionTitle text="ข้อมูลทางเทคนิค" accent={accent} />
          <Card accent={accent}>
            <KvRow k="แพลตฟอร์ม" v="Web / Android APK (Capacitor)" />
            <KvRow k="ภาษา" v="TypeScript / Java" />
            <KvRow
              k="กราฟิก"
              v="กระดานและเอฟเฟกต์วาดด้วยโค้ด (2.5D Canvas) ตัวหมากเรนเดอร์ 3D"
            />
            <KvRow k="เวอร์ชัน" v={APP_VERSION} />
            <KvRow k="สถานะ" v="รุ่นทดลอง กำลังพัฒนาต่อเนื่อง" />
          </Card>

          <p className="text-[11px] text-[#8E999B] text-center tracking-[0.06em] pt-5">
            สร้างด้วยความตั้งใจโดย Tum, Claude, Google AI Studio และ GitHub
          </p>
        </div>
      </div>
    </div>
  );
}
