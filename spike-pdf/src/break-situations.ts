// The sample for the page-break rules: made-up scenes, with every difficult situation
// repeated at many heights so that each one meets the end of a page on every paper and size.
import { sampleScreenplay } from "./sample.ts";
import type { ElementType, ScreenplayElement, TextRun } from "./screenplay.ts";

interface Draft {
  type: ElementType;
  content: TextRun[];
  pageBreakBefore?: boolean;
}

const draft = (type: ElementType, text: string): Draft => ({
  type,
  content: [{ text }],
});
const onNewPage = (element: Draft): Draft => ({
  ...element,
  pageBreakBefore: true,
});

const sentences = [
  "Anh nhớ con đường này hồi chưa có đèn, tối đến phải cầm đuốc mà đi.",
  "Không.",
  "Mẹ cất lá thư dưới đáy hòm, mười năm rồi không ai dám mở ra xem.",
  "Nếu chuyến tàu đêm nay không tới, mình sẽ đi bộ dọc đường ray cho đến khi trời sáng.",
  "Em nghe thấy không? Tiếng sáo ở bên kia sông.",
  "Cứ để cửa mở, biết đâu nó lại về.",
];
const actions = [
  "Cánh cửa gỗ khép lại.",
  "Thủy đặt cây đèn dầu lên bậu cửa, nhìn ngọn lửa nghiêng theo từng cơn gió lùa qua khe vách.",
  "Ngoài sân, lũ trẻ chạy đuổi nhau quanh gốc bàng, tiếng cười lẫn vào tiếng mưa đang nặng hạt dần trên mái tôn.",
  "Ông Khuê lần theo bức tường ẩm, dừng ở từng khung ảnh, lấy tay áo lau lớp bụi trên mặt kính rồi lặng lẽ đi tiếp về phía cuối hành lang tối.",
];
const names = [
  "Lan",
  "Minh (V.O.)",
  "Bà Hường (O.S.)",
  "Thủy (cont'd)",
  "Lan (V.O.) (CONT'D)",
  // Needs two lines with (CONT'D) after it.
  "Người bán vé số ở cổng chợ (V.O.)",
];

// With this seed, `pnpm check:pages` meets every situation in all six exports.
export function breakSample(
  minimumElements = 1750,
  seed = 43,
): ScreenplayElement[] {
  const random = seededRandom(seed);
  const upTo = (limit: number): number => Math.floor(random() * limit);
  const pick = <T>(options: T[]): T => options[upTo(options.length)] as T;
  const join = (options: string[], from: number, to: number): string =>
    Array.from({ length: from + upTo(to - from + 1) }, () =>
      pick(options),
    ).join(" ");

  const heading = (): Draft =>
    draft(
      "sceneHeading",
      pick([
        "Int. Nhà ông Khuê - Đêm",
        "Ext. Bờ sông - Rạng sáng",
        "Int./Ext. Toa tàu cuối cùng của chuyến tàu chợ chạy qua cầu Long Biên - Chiều muộn",
      ]),
    );
  const action = (): Draft => draft("action", join(actions, 1, 2));
  const speech = (from: number, to: number): Draft[] => [
    draft("character", pick(names)),
    draft("dialogue", join(sentences, from, to)),
  ];
  const note = (): Draft =>
    draft(
      "parenthetical",
      pick(["khẽ", "quay mặt đi, tay vẫn giữ chặt chiếc túi vải"]),
    );

  const situations: (() => Draft[])[] = [
    () => [...Array.from({ length: 6 }, heading), action()],
    () => [heading(), ...speech(1, 3)],
    () => [draft("subheader", "Gác xép"), action()],
    () => [draft("shot", "Cận cảnh: bàn tay run"), ...speech(1, 2)],
    () => [draft("special", "Hồi tưởng"), heading(), action()],
    // A page may end between two of these, but not after the last one.
    () => [
      draft("shot", "Cận cảnh: chiếc đồng hồ"),
      draft("special", "Toàn cảnh: sân ga vắng"),
      draft("shot", "Cận cảnh: tấm vé rách"),
      action(),
    ],
    () => [action(), draft("transition", "Cắt sang:"), heading(), action()],
    () => [
      ...speech(2, 5),
      draft("transition", "Mờ dần sang:"),
      heading(),
      action(),
    ],
    () => [
      draft("character", "Người bán vé số ở cổng chợ (V.O.)"),
      draft("dialogue", join(sentences, 3, 6)),
      draft("transition", "Cắt sang:"),
      heading(),
      action(),
    ],
    () => [
      heading(),
      draft("transition", "Chồng mờ sang:"),
      heading(),
      action(),
    ],
    () => speech(3, 8),
    () => [
      draft("character", pick(["Thủy (cont'd)", "Lan (V.O.) (CONT'D)"])),
      draft("dialogue", join(sentences, 3, 8)),
    ],
    () => [
      ...speech(1, 2),
      ...Array.from({ length: 4 }, () => [
        note(),
        draft("dialogue", join(sentences, 1, 2)),
      ]).flat(),
    ],
    () => [
      draft("character", pick(names)),
      note(),
      draft("dialogue", join(sentences, 1, 5)),
    ],
    // A speech that ends with a Parenthetical, and a name that says nothing.
    () => [...speech(1, 3), note()],
    () => [draft("character", pick(names)), action()],
    () => [action(), action(), action()],
    () => [draft("action", "Mưa.\n\nMưa nữa.\n\nRồi tạnh."), action()],
    () => [
      draft("character", "Người hát rong"),
      draft(
        "dialogue",
        "Sông sâu con nước chảy xuôi\nThuyền ai neo đậu bên trời\n\nĐò đưa một chuyến rồi thôi\nBến xưa còn đợi một người",
      ),
    ],
  ];

  // Each of these appears once.
  const specials: Draft[][] = [
    // Longer than a page, so it is cut twice, also without (CONT'D) in the name.
    [
      draft("character", "Ông Khuê (V.O.)"),
      draft(
        "dialogue",
        Array.from({ length: 100 }, () => pick(sentences)).join(" "),
      ),
    ],
    [
      draft(
        "action",
        Array.from({ length: 50 }, () => pick(actions)).join(" "),
      ),
    ],
    [onNewPage(heading()), action()],
    [action(), onNewPage(action())],
    // These manual breaks go against a rule.
    [heading(), onNewPage(action())],
    [action(), onNewPage(draft("transition", "Cắt sang:"))],
    [draft("shot", "Cận cảnh: ngọn nến tắt"), onNewPage(action())],
    [...speech(3, 4), onNewPage(draft("dialogue", join(sentences, 3, 4)))],
    // Dialogue without a name.
    [
      draft("action", "Giọng nói vang lên từ chiếc loa cũ."),
      draft(
        "dialogue",
        Array.from({ length: 50 }, () => pick(sentences)).join(" "),
      ),
    ],
    // Elements without visible text.
    [draft("action", ""), draft("action", " \n "), action()],
    [
      draft("character", "Lan"),
      draft("parenthetical", ""),
      draft("dialogue", "Dạ."),
    ],
    [draft("sceneHeading", ""), action()],
    // Words that are longer than any line.
    [
      draft("action", `Tiếng hú: ${"ếôừ".repeat(30)}.`),
      draft("character", "Minh"),
      draft("parenthetical", "ừ".repeat(60)),
      draft("dialogue", `Ơ ${"ớ".repeat(90)} hết-hơi—rồi.`),
    ],
    // A montage longer than a page.
    [
      heading(),
      ...Array.from({ length: 50 }, (_, index) =>
        draft(
          (["shot", "subheader", "special"] as const)[index % 3] ?? "shot",
          `Cảnh ${index + 1}`,
        ),
      ),
      action(),
    ],
    // A manual break right after the name.
    [
      draft("character", "Minh"),
      onNewPage(draft("dialogue", "Không ai trả lời.")),
      action(),
    ],
  ];

  const scenes = scenesOf(sampleScreenplay(60));
  const drafts: Draft[] = [draft("transition", "Mờ dần lên:")];
  for (let turn = 0; drafts.length < minimumElements; turn += 1) {
    if (turn < 2 || turn % 9 === 0) drafts.push(...(scenes.shift() ?? []));
    if (turn % 12 === 11) drafts.push(...(specials.shift() ?? []));
    drafts.push(...pick(situations)());
  }
  if (specials.length > 0) throw new Error("The sample is too short.");

  // The last text is a Subheader, which may only end a page here.
  drafts.push(
    draft("subheader", "Hết"),
    ...Array.from({ length: 40 }, () => draft("action", "")),
    draft("sceneHeading", ""),
  );
  return drafts.map((element, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    ...element,
  }));
}

function scenesOf(elements: ScreenplayElement[]): Draft[][] {
  const scenes: Draft[][] = [];
  for (const { type, content } of elements) {
    if (type === "sceneHeading") scenes.push([]);
    scenes.at(-1)?.push({ type, content });
  }
  return scenes;
}

// A fixed seed, so the sample is the same on every run.
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}
