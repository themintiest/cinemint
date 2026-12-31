// A made-up screenplay. The first two scenes are written by hand to show every element
// and awkward text; the rest are put together from parts to reach any length.
import type { ElementType, ScreenplayElement, TextRun } from "./screenplay.ts";

type Draft = [type: ElementType, content: string | TextRun[]];

const openingScenes: Draft[][] = [
  [
    ["sceneHeading", "Int. Quán phở nhỏ trong ngõ - Sáng sớm"],
    [
      "action",
      "Hơi nước bốc lên từ nồi nước dùng. LAN (30) lau từng chiếc bàn gỗ đã sờn mép, thỉnh thoảng ngước nhìn ra con ngõ còn ướt mưa.",
    ],
    [
      "action",
      "Trên tường, tấm bảng viết tay: Giá $5 #1 @quan_pho *ngon* _rẻ_",
    ],
    [
      "action",
      "Dưới bảng: C:\\pho\\menu [a] <b> {c} `d` ~e~ // /* \"f\" 'g' = 1 -- 2 ... 100%",
    ],
    ["character", "Lan"],
    ["parenthetical", "nói vọng vào bếp"],
    [
      "dialogue",
      "Mẹ ơi, hôm nay mình bán đến mấy giờ? Con phải ra bến xe trước khi trời tối.",
    ],
    ["character", "Bà Hường (V.O.)"],
    ["dialogue", "Hết phở thì nghỉ."],
    ["parenthetical", "ngập ngừng, rồi hạ giọng như sợ người khác nghe thấy"],
    ["dialogue", "Mà con ra bến xe đón ai?"],
    ["subheader", "Gian bếp"],
    [
      "action",
      [
        { text: "Bà Hường (60) " },
        { text: "dừng tay", marks: ["bold"] },
        { text: ". Lá thư trên kệ có dòng chữ " },
        { text: "Sài Gòn, mùa mưa", marks: ["italic"] },
        { text: ", tên người gửi " },
        { text: "gạch chân", marks: ["underline"] },
        { text: ", địa chỉ " },
        { text: "đã bị xóa", marks: ["strikethrough"] },
        { text: ". " },
        {
          text: "Tất cả cùng lúc.",
          marks: ["bold", "italic", "underline", "strikethrough"],
        },
      ],
    ],
    ["shot", "Cận cảnh: con dấu bưu điện nhòe nước"],
    ["special", "Flashback --"],
    ["transition", "Cắt sang:"],
  ],
  [
    [
      "sceneHeading",
      "Ext. Bến xe miền Đông, khu vực đường Nguyễn Xiển ẰẮẲẴ ỂỄỘỰ kéo dài xuống dòng thứ hai - Chiều",
    ],
    ["action", "Loa phát thanh rè rè. Một người hát rong ngồi bên cột đèn."],
    ["character", "Người hát rong"],
    [
      "dialogue",
      "Đường về quê mẹ xa xa\nMưa rơi ướt cả hiên nhà ngày xưa\nAi đi có nhớ hay chưa",
    ],
    ["special", "Intercut -- Lan / Minh"],
    ["character", "Minh"],
    [
      "dialogue",
      [
        { text: "Anh " },
        { text: "không", marks: ["italic"] },
        {
          text: " quên. Anh chỉ không biết phải bắt đầu từ đâu, sau ngần ấy năm im lặng.",
        },
      ],
    ],
    [
      "action",
      "Trên màn hình: Liênkết_rấtdài_khôngcókhoảngtrắng_để_thử_ngắt_giữa_từ_khi_quá_một_dòng.",
    ],
    ["transition", "Mờ dần sang:"],
  ],
];

const places = [
  "Căn hộ của Minh",
  "Chợ nổi",
  "Sân ga",
  "Phòng tranh",
  "Cầu Long Biên",
];
const times = ["Sáng", "Trưa", "Chiều", "Đêm"];
const names = ["Lan", "Minh", "Bà Hường", "Ông Khuê (O.S.)", "Thủy"];
const manners = ["thì thầm", "cười", "không nhìn lên", "sau một lúc im lặng"];
const actions = [
  "Gió thổi tung tấm rèm.",
  "Tiếng còi tàu vọng lại từ phía xa, rồi tắt hẳn.",
  "Minh đặt chiếc va li xuống nền gạch ướt và đứng yên rất lâu.",
  "Thủy gấp lá thư làm bốn, nhét vào túi áo khoác đã bạc màu.",
  "Những ngọn đèn đường lần lượt bật sáng.",
];
const sentences = [
  "Em đã đợi ở đây từ lúc trời chưa sáng.",
  "Không ai nói với anh chuyện đó cả.",
  "Mình đi thôi, kẻo lỡ chuyến cuối.",
  "Ngày xưa chỗ này là một cái ao, mùa hè sen nở kín mặt nước.",
  "Anh có chắc không?",
  "Nếu mẹ hỏi thì cứ nói là em về muộn.",
];

export function sampleScreenplay(sceneCount: number): ScreenplayElement[] {
  const random = seededRandom(1);
  const upTo = (limit: number): number => Math.floor(random() * limit);
  const pick = (options: string[]): string =>
    options[upTo(options.length)] ?? "";
  const join = (options: string[], limit: number): string =>
    Array.from({ length: 1 + upTo(limit) }, () => pick(options)).join(" ");

  const generatedScene = (): Draft[] => {
    const scene: Draft[] = [
      [
        "sceneHeading",
        `${pick(["Int.", "Ext."])} ${pick(places)} - ${pick(times)}`,
      ],
      ["action", join(actions, 4)],
    ];
    const speechCount = 3 + upTo(5);
    for (let speech = 0; speech < speechCount; speech += 1) {
      scene.push(["character", pick(names)]);
      if (random() < 0.3) scene.push(["parenthetical", pick(manners)]);
      scene.push(["dialogue", join(sentences, 6)]);
      if (random() < 0.3) scene.push(["action", join(actions, 3)]);
    }
    if (random() < 0.3)
      scene.push(["subheader", pick(["Hành lang", "Ban công"])]);
    if (random() < 0.3) scene.push(["shot", "Toàn cảnh từ trên cao"]);
    scene.push(["action", join(actions, 2)]);
    if (random() < 0.4) scene.push(["transition", "Cắt sang:"]);
    return scene;
  };

  const scenes = Array.from(
    { length: sceneCount },
    (_, index) => openingScenes[index] ?? generatedScene(),
  );
  return scenes.flat().map(([type, content], index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    type,
    content: typeof content === "string" ? [{ text: content }] : content,
  }));
}

// A fixed seed, so the same length always gives the same screenplay.
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}
