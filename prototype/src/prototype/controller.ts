import { useState } from 'react'

export type Controller = {
  id: string
  label: string
  demo: true
}

const preferenceKey = 'mira.controller.demo'
const controllers: Controller[] = [
  { id: 'demo-a', label: '演示 A', demo: true },
  { id: 'demo-b', label: '演示 B', demo: true },
]

const labels = controllers.map(model => model.label)

function initialSelection() {
  const saved = localStorage.getItem(preferenceKey)
  // 只有首次使用才给默认值，失效的选择必须由用户重新确认。
  return saved === null ? controllers[0] : controllers.find(model => model.id === saved)
}

export function useController(notify: (text: string) => void) {
  const [selected, setSelected] = useState<Controller | undefined>(initialSelection)

  function select(label: string) {
    const model = controllers.find(item => item.label === label)
    if (!model) return
    setSelected(model)
    try {
      localStorage.setItem(preferenceKey, model.id)
    } catch {
      notify('已切换主控模型，本次偏好未保存')
    }
  }

  const warning = controllers.length ? '主控模型不可用，请重新选择' : '暂无可用的主控模型'
  return { selected, labels, select, warning }
}

export type ControllerChoice = ReturnType<typeof useController>
