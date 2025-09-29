'use client'

// 导入React相关hooks
import { useEffect, useRef, useState } from 'react'

// 导入MediaPipe手势识别相关库
import { FilesetResolver, GestureRecognizer, DrawingUtils, NormalizedLandmark } from '@mediapipe/tasks-vision'
// 导入NextUI组件库的模态框相关组件
import { useDisclosure, Modal, ModalContent, ModalHeader, ModalBody } from '@nextui-org/modal'
// 导入NextUI组件库的按钮和链接组件
import { Button } from '@nextui-org/button'
import { Link } from '@nextui-org/link'

// 定义手部关键点的索引常量
const THUMB_TIP_INDEX = 4 // 拇指尖的索引
const INDEX_FINGER_TIP_INDEX = 8 // 食指尖的索引
const SMOOTHING_FACTOR = 0.3 // 线条平滑因子，用于减少绘制时的抖动
// 全局变量，存储上一次绘制的位置
let prevX: number, prevY: number

export default function Home() {
  // 状态：存储画布尺寸
  const [canvasSize, setCanvasSize] = useState([0, 0])

  // 准备视频流函数：获取用户摄像头权限并设置视频元素
  const prepareVideoStream = async () => {
    // 请求摄像头权限
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: true,
    })

    // 如果视频引用存在，设置视频源并添加加载完成事件监听
    if (videoRef.current) {
      videoRef.current.srcObject = stream
      videoRef.current.addEventListener('loadeddata', () => {
        process() // 视频加载完成后开始处理
      })
    }
  }

  // 主要的处理函数：初始化手势识别器并设置渲染循环
  const process = async () => {
    let lastWebcamTime = -1 // 记录上一次处理的时间戳，避免重复处理同一帧
    // 初始化MediaPipe视觉任务解析器
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
    )

    // 创建手势识别器实例
    const gestureRecognizer = await GestureRecognizer.createFromOptions(vision, {
      baseOptions: {
        // 预训练模型路径
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-tasks/gesture_recognizer/gesture_recognizer.task',
        delegate: 'GPU', // 使用GPU加速
      },
      numHands: 1, // 只识别一只手
      runningMode: 'VIDEO', // 视频模式（实时处理）
    })

    // 获取各个画布的引用和上下文
    const landmarkCanvas = landmarkCanvasRef.current
    const landmarkCanvasCtx = landmarkCanvas?.getContext('2d')
    const strokeCanvas = strokeCanvasRef.current
    const strokeCanvasCtx = strokeCanvas?.getContext('2d')
    const video = videoRef.current!

    // 渲染循环函数：持续处理视频帧并识别手势
    const renderLoop = () => {
      // 安全检查：确保所有必要的元素都已就绪
      if (!video || !landmarkCanvas || !landmarkCanvasCtx || !strokeCanvasCtx) {
        return
      }

      // 如果当前帧已经处理过，则跳过
      if (video.currentTime === lastWebcamTime) {
        requestAnimationFrame(renderLoop)
        return
      }

      lastWebcamTime = video.currentTime // 更新最后处理的时间戳
      const startTimeMs = performance.now() // 记录开始时间用于性能测量
      // 对当前视频帧进行手势识别
      const result = gestureRecognizer.recognizeForVideo(video, startTimeMs)

      // 如果检测到手部关键点
      if (result.landmarks) {
        const width = landmarkCanvas.width
        const height = landmarkCanvas.height
        // 如果没有检测到手部，清除关键点画布
        if (result.landmarks.length === 0) {
          landmarkCanvasCtx.clearRect(0, 0, width, height)
        } else {
          // 遍历所有检测到的手部（这里只处理一只手）
          result.landmarks.forEach(landmarks => {
            // 获取拇指尖和食指尖的坐标
            const thumbTip = landmarks[THUMB_TIP_INDEX]
            const indexFingerTip = landmarks[INDEX_FINGER_TIP_INDEX]

            // 计算两指之间的水平和垂直距离（像素单位）
            const dx = (thumbTip.x - indexFingerTip.x) * width
            const dy = (thumbTip.y - indexFingerTip.y) * height

            // 判断两指是否接触（距离小于50像素）
            const connected = dx < 50 && dy < 50
            if (connected) {
              // 如果接触，将食指尖坐标转换为画布坐标并绘制线条
              const x = (1 - indexFingerTip.x) * width // 水平翻转坐标（因为视频是镜像的）
              const y = indexFingerTip.y * height
              drawLine(strokeCanvasCtx, x, y)
            } else {
              // 如果不接触，重置上一次绘制的位置
              prevX = prevY = 0
            }
            // 绘制手部关键点和连接线
            drawLandmarks(landmarks, landmarkCanvasCtx, width, height, connected)
          })
        }
      }
      // 请求下一帧动画，持续循环处理
      requestAnimationFrame(() => {
        renderLoop()
      })
    }

    // 启动渲染循环
    renderLoop()
  }

  // 绘制手部关键点和连接线的函数
  const drawLandmarks = (
    landmarks: NormalizedLandmark[], // 标准化后的关键点坐标数组
    ctx: CanvasRenderingContext2D, // 画布上下文
    width: number, // 画布宽度
    height: number, // 画布高度
    connected: boolean // 是否处于绘制状态（两指接触）
  ) => {
    const drawingUtils = new DrawingUtils(ctx) // 创建MediaPipe绘图工具
    ctx.clearRect(0, 0, width, height) // 清除画布
    // 绘制手部关键点之间的连接线
    drawingUtils.drawConnectors(landmarks, GestureRecognizer.HAND_CONNECTIONS, {
      color: connected ? '#00FF00' : '#FFCF49', // 绿色线条
      lineWidth: connected ? 5 : 2, // 如果处于绘制状态，线条更粗
    })
    // 绘制手部关键点
    drawingUtils.drawLandmarks(landmarks, {
      color: '#FF0000', // 红色点
      lineWidth: 1, // 点的大小
    })
  }

  // 绘制线条的函数
  const drawLine = (ctx: CanvasRenderingContext2D, x: number, y: number) => {
    // 如果没有上一次的位置，使用当前位置作为起点
    if (!prevX || !prevY) {
      prevX = x
      prevY = y
    }

    // 使用平滑因子计算平滑后的坐标，减少抖动
    const smoothedX = prevX + SMOOTHING_FACTOR * (x - prevX)
    const smoothedY = prevY + SMOOTHING_FACTOR * (y - prevY)

    // 设置线条样式
    ctx.lineWidth = 5 // 线条宽度
    ctx.beginPath() // 开始新路径
    ctx.moveTo(prevX, prevY) // 移动到上一次的位置
    ctx.lineTo(smoothedX, smoothedY) // 绘制到平滑后的新位置
    ctx.strokeStyle = 'white' // 白色线条
    ctx.stroke() // 绘制线条
    ctx.save() // 保存画布状态

    // 更新上一次的位置为平滑后的位置
    prevX = smoothedX
    prevY = smoothedY
  }

  // 组件挂载后执行：准备视频流
  useEffect(() => {
    prepareVideoStream()
  }, [])

  // 响应窗口大小变化：调整画布尺寸
  useEffect(() => {
    const handleResize = () => {
      setCanvasSize([window.innerWidth, window.innerHeight])
    }
    handleResize() // 初始调用

    // 添加窗口大小变化事件监听
    window.addEventListener('resize', handleResize)

    // 清理函数：移除事件监听
    return () => {
      window.removeEventListener('resize', handleResize)
    }
  }, [])

  // 创建各个元素的引用
  const videoRef = useRef<HTMLVideoElement>(null) // 视频元素引用
  const landmarkCanvasRef = useRef<HTMLCanvasElement>(null) // 关键点画布引用
  const strokeCanvasRef = useRef<HTMLCanvasElement>(null) // 绘制画布引用

  // 使用NextUI的模态框控制hook
  const { isOpen, onOpen, onOpenChange } = useDisclosure()

  // 返回组件JSX
  return (
    <div className="flex flex-col items-center min-h-screen p-8 w-full justify-center bg-gradient-to-tr from-black to-[#10182f]">
      {/* GitHub星标按钮 */}
      <iframe
        src="https://ghbtns.com/github-btn.html?user=Cygra&repo=hand-gesture-whiteboard&type=star&count=true&size=large"
        width="170"
        height="30"
        title="GitHub"
        className={'fixed top-2 left-2 z-50'}
      />
      {/* 使用说明 */}
      <div className={'fixed top-2 underline text-white text-center'}>
        {'Connect your index finger tip and thumb tip (like 👌) to draw.'}
        <br />
        {'连接食指和拇指的指尖（就像 👌），开始画图。'}
      </div>
      {/* 关键点画布：用于显示手部关键点和连接线 */}
      <canvas
        ref={landmarkCanvasRef}
        className={'fixed inset-0 z-10'}
        width={canvasSize[0] || 640}
        height={canvasSize[1] || 480}
        style={{
          transform: 'rotateY(180deg)', // 水平翻转，使显示更自然
        }}
      />
      {/* 绘制画布：用于显示用户绘制的线条 */}
      <canvas
        ref={strokeCanvasRef}
        className={'fixed inset-0 z-10'}
        width={canvasSize[0] || 640}
        height={canvasSize[1] || 480}
      />
      {/* 视频元素：显示摄像头画面 */}
      <video
        playsInline
        ref={videoRef}
        autoPlay
        muted
        className={'fixed right-0 bottom-0 w-80 test-ooz'}
        style={{
          transform: 'rotateY(180deg)', // 水平翻转，使显示更自然
        }}
      />
      {/* 关于按钮：打开模态框 */}
      <Button onPress={onOpen} className={'fixed top-2 right-2 z-50'} color="primary" variant="shadow">
        About
      </Button>
      {/* 关于模态框 */}
      <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
        <ModalContent className={'bg-[#10082c]'}>
          <ModalHeader className="flex flex-col gap-1">About</ModalHeader>
          <ModalBody>
            <p>
              基于 Next.js 和 Mediapipe tasks-vision Gesture Recognizer 实现的手势白板。
              <br />
              通过摄像头实时画面识别手势，在屏幕上绘制相应的路径。
            </p>
            <p>
              A gesture whiteboard based on Next.js and Mediapipe tasks-vision Gesture Recognizer.
              <br />
              Recognize gestures through real-time camera images and draw corresponding paths on the screen.
            </p>
            <p>其他 Mediapipe + Next.js 项目：</p>
            <p>Other Mediapipe + Next.js projects:</p>
            <p>
              <Link href="https://cygra.github.io/danmaku-mask/">Danmaku Mask</Link>
            </p>
          </ModalBody>
        </ModalContent>
      </Modal>
    </div>
  )
}
