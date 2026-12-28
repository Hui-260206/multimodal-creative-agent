export const modes = { image: '图片生成', edit: '图片编辑', video: '视频生成' }
export type Mode = keyof typeof modes
export const ratios = ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2']
export const models = {
  image: ['Mira Image 3.0', 'Mira Image 2.5', 'Mira Art'],
  edit: ['Mira Edit 2.0', 'Mira Retouch'],
  video: ['Mira Video 2.0', 'Mira Cinema'],
}
export const styles = ['默认风格', '电影感', '复古胶片', '清新明亮', '黑白', '梦幻柔光']
export interface Draft {
  mode: Mode
  model: string
  prompt: string
  reference?: string
  ratio: string
  count: number
  duration: number
  style: string
}
export interface Work extends Draft {
  id: string
  title: string
  cover: string
  clip?: string
  time?: number
  keywords?: RegExp
}
export function initial(mode: Mode): Draft {
  return {
    mode, model: models[mode][0], prompt: '',
    ratio: mode === 'video' ? '16:9' : mode === 'edit' ? '原比例' : '1:1',
    count: 1, duration: 5, style: styles[0],
  }
}

function example(id: string, title: string, prompt: string, keywords: RegExp, video = false): Work {
  return {
    ...initial(video ? 'video' : 'image'),
    id, title, prompt, keywords, ratio: '3:2',
    cover: '/art/' + id + '.png',
    clip: video ? '/art/' + id + '.webm' : undefined,
  }
}
export const examples = [
  example('cloud', '云端漫游', '晴朗蓝天下，巨大的粉色棉花糖云悬浮在翠绿山丘上，一个白衣人站在草地中央，超现实主义摄影，明亮柔和的光线', /云|草地|山丘|梦|天空|cloud|sky/i),
  example('portrait', '橘色引力', '橙色背景前的时尚人像，短发模特戴着橙色墨镜，微风吹动发丝，高饱和配色，杂志封面质感', /人像|写真|模特|时尚|眼镜|橙|肖像|portrait|girl/i),
  example('rain', '霓虹雨夜', '雨夜的东京小巷，行人撑着透明雨伞，霓虹灯映在积水中，镜头缓缓向前推进，赛博朋克电影感', /雨|夜|霓虹|赛博|街|东京|城市|night|rain|city/i, true),
  example('bunny', '耳机里的世界', '一只戴着淡紫色耳机的毛绒小白兔，薰衣草紫背景，柔和的棚拍光线，细腻毛发，3D 潮玩渲染', /兔|动物|萌|毛|玩|3d|耳机|猫|狗|bunny|cat/i),
  example('perfume', '林间香气', '一瓶浅绿色磨砂香水立于林间青苔上，晨光穿过树叶，瓶身挂着露珠，自然清新的商业产品摄影', /绿|香|产品|瓶|森林|树|perfume/i),
  example('drive', '海岸公路', '从高处跟拍一辆红色复古汽车，沿着蔚蓝太平洋边的公路行驶，浪花拍打海岸，温暖的午后阳光', /车|路|海|浪|car|sea|ocean/i, true),
  example('summer', '盛夏来信', '戴草帽的女孩站在雏菊花海中眺望远方，白裙随风飘动，日系手绘动画风格，夏日的蓝天白云', /花|女孩|少女|动漫|插画|夏|二次元|anime/i),
  example('mountain', '日照金山', '日出时分的雪山，晨雾在山谷间流动，金色阳光照亮山峰，镜头缓慢拉远，壮阔的自然风光', /山|雾|雪|日出|日落|夕阳|风景|mountain/i, true),
]
export const editPrompts = ['调整为复古胶片色调，增加暖色氛围', '转换成高对比度黑白摄影', '提亮画面，营造梦幻柔光效果']
export const cost = (draft: Draft) => draft.mode === 'video' ? draft.duration * 4 : draft.count * 5

export function matchExample(prompt: string, mode: Mode) {
  const exact = examples.find(item => item.prompt === prompt)
  if (exact) return exact
  const match = examples.find(item => item.keywords?.test(prompt))
  if (match) return match
  const choices = examples.filter(item => (mode === 'video') === !!item.clip)
  const hash = Array.from(prompt).reduce((acc, char) => acc + char.charCodeAt(0), 0)
  return choices[hash % choices.length]
}
