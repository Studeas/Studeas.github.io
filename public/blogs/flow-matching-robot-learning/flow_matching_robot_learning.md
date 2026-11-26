<a id="top"></a>

# Flow Matching in Robot Learning

与 Diffusion Model 类似，Flow Matching（流匹配，FM）也是一种生成模型的训练范式。它学习一个连接噪声分布与目标数据分布的速度场（Velocity Field），再通过积分将初始噪声逐步变换为目标数据分布中的样本。Flow Matching **是一种生成模型的训练范式**，可以搭配 Transformer、DiT、U-Net 等不同的网络 backbone。

在 Robot Learning 中，Flow Matching 已经成为生成式 Policy 的重要技术路线，π₀ 等 VLA 模型也使用了基于 Flow Matching 的 Action Expert。这篇文章从基本想法、数学形式到训练与推理流程，梳理它在 robot learning 中的具体实现。

[GitHub code](https://github.com/Studeas/mini-flow-matching-policy)：提供一份可直接运行的极简 Flow Matching 实现，在 PushT 任务上学习动作策略。

## 目录

- [1. 条件动作分布](#s-1)
- [2. 速度场与生成动力学](#s-2)
- [3. 速度监督与 CFM 损失](#s-3)
- [4. ODE 推理与采样随机性](#s-4)
- [5. Robot Learning 中的基本建模](#s-5)
- [附录 A★：概率路径、Rectified Flow 与 Optimal Transport](#appendix-a)
- [附录 B★：噪声、数据与速度预测的转换](#appendix-b)
- [附录 C★：速度回归与分布运输](#appendix-c)

<a id="s-1"></a>

## 1. 条件动作分布

<a id="s-1-1"></a>

### 1.1 同一观测，可能有多个正确动作

假设机器人要绕过障碍物去抓一个杯子。人类演示可能从左边绕，也可能从右边绕，两种选择都能成功。问题在于：如果直接把两个动作逐坐标平均，得到的动作可能指向障碍物。这种问题被称作**多模态（multimodal）问题**。“模态”在这里指不同的行动方案，而非相机、语言等不同传感器模态。

传统确定性行为克隆（Behavior Cloning，BC）常写成：

$$
\hat a=\pi_\theta(o),\qquad
\mathcal L_{\mathrm{BC}}=\mathbb E\|\pi_\theta(o)-a\|^2.
$$

其中，$o$ 是观测，$a$ 是演示动作，$\theta$ 是网络参数。对相同观测，网络只能输出一个答案；平方误差的理想最优解是条件均值 $\mathbb E[a\mid o]$。这意味着，它会倾向于把不同示范的答案折中。

因此，如果目标是一种正确动作，直接回归通常已经足够。对于存在多种操作方式的任务，我们更希望学习 human expert demonstration 的**条件动作分布 $p_{\mathrm{data}}(a\mid o)$**：**给定当前观测，各种动作有多大可能出现。** 这样在推理时就可以从分布中采样，生成不同但完整、协调的动作方案。

<a id="s-1-2"></a>

### 1.2 高斯先验与分布运输

Expert demo 只给出了动作分布中的有限样本。要让 Policy 生成新的动作，需要一种可以直接采样、并且能够学习复杂分布的方式。Flow Matching 选择标准高斯分布作为起点：

$$
\epsilon\sim\mathcal N(0,I).
$$

$\mathcal N(0,I)$ 表示均值为零、协方差为单位矩阵的高斯分布。

**FM 学习从高斯分布到专家动作分布的连续变换。** 从高斯分布中采样多个初始噪声，分别沿学习到的速度场演化，最终的动作样本便形成目标分布。

![图 1：从标准高斯到双峰目标分布的一维概率路径示意。三个阶段使用相同的密度刻度。](assets/figure_01_distribution.svg)

*图 1：从标准高斯到双峰目标分布的一维概率路径示意。三个阶段使用相同的密度刻度。*

这里的 Flow 定义在数据空间中。对于机器人策略，这个空间可以是单个 Action，也可以是整个 Action Chunk；Flow Time 中的动作向量只用于生成计算，最终输出才交给控制器执行。

<a id="s-2"></a>

## 2. 速度场与生成动力学

<a id="s-2-1"></a>

### 2.1 区分物理时间 $t$ 和生成时间 $\tau$

| 符号 | 含义 | 例子 |
| --- | --- | --- |
| $t$ | 机器人执行动作的物理时间步 | 第 10、11、12 个控制时刻 |
| $\tau$ | 模型内部的生成时间，从噪声 0 演化到数据 1 | 第一次更新时 0，下一次 0.1 |

例如，一次生成未来 50 个动作，使用 10 次网络调用。**50 是动作序列长度，10 是生成这整段序列所用的积分步数。** 每次积分都会更新全部 50 个动作，不是每次只生成一个动作。

为避免把维度混在一起，正文先把整个待生成对象记为一个向量 $x\in\mathbb R^d$。到机器人部分，再把它还原成 $H\times D$ 的动作矩阵，二者只是不同的存储形状。

<a id="s-2-2"></a>

### 2.2 向量场：给出当前位置的变化速度

FM 的神经网络写成：

$$
v_\theta(x,\tau,o)\in\mathbb R^d.
$$

| 输入 / 输出 | 含义 |
| --- | --- |
| 观测 $o$ | 环境状态与任务条件 |
| 中间动作 $x$ | 当前生成状态 |
| 生成时间 $\tau$ | 当前生成阶段 |
| 输出 $v_\theta$ | 中间动作的变化率 |

暂时省略观测，可以把函数类型写成：

$$
v:\mathbb R^d\times[0,1]\longrightarrow\mathbb R^d.
$$

函数接收一个含有 $d$ 个实数的向量，以及一个 0 到 1 之间的时间，输出另一个含有 $d$ 个实数的向量。

这个函数被称为时变向量场（Time-dependent Vector Field）：它给生成空间中的每个位置、每个时刻指定一个速度。网络预测的是当前动作向量应该怎样变化，而不是直接回归最终动作。

<a id="s-2-3"></a>

### 2.3 从速度场到生成动作

用 $z_\tau$ 表示推理时实际生成的状态：

$$
\frac{\mathrm d z_\tau}{\mathrm d\tau}
=v_\theta(z_\tau,\tau,o),\qquad z_0=\epsilon.
$$

左边是中间动作随生成时间的变化率，右边是网络预测的速度。给定初始噪声 $z_0$，沿这个速度场积分就得到最终动作 $z_1$。它定义了一个常微分方程（ODE）。这里的速度属于动作生成空间，和机械臂末端的物理速度是两回事。

<a id="s-3"></a>

## 3. 速度监督与 CFM 损失

<a id="s-3-1"></a>

### 3.1 训练数据提供状态-动作对

训练数据给出观测与专家动作的配对 $(o,a)$。每对样本只提供终点 $a$，并没有告诉我们从随机噪声出发应该怎样走。为了获得速度监督，我们人为构造从噪声到动作的路径。

对于一个训练样本，我们再独立采样：

$$
\epsilon\sim\mathcal N(0,I),\qquad
\tau\sim\mathcal U(0,1).
$$

**高斯噪声 $\epsilon$ 的形状与专家动作完全相同**；$\tau$ 是一个标量，对它的随机采样让网络在训练中能够见到不同的生成阶段。

<a id="s-3-2"></a>

### 3.2 连接噪声与动作

利用线性插值定义一条直线：

$$
\boxed{x_\tau=(1-\tau)\epsilon+\tau a.}
$$

当 $\tau=0$ 时，$x_0=\epsilon$，是纯噪声；当 $\tau=1$ 时，$x_1=a$，是真实动作。中间状态是二者的加权组合。

现在固定这一次采到的 $\epsilon$ 与 $a$，只对于 $\tau$ 逐项求导：

$$
\begin{aligned}
\frac{\mathrm d x_\tau}{\mathrm d\tau}
&=\frac{\mathrm d(1-\tau)}{\mathrm d\tau}\epsilon
  +\frac{\mathrm d\tau}{\mathrm d\tau}a\\
&=-\epsilon+a\\
&=a-\epsilon.
\end{aligned}
$$

这一步的起点 $\epsilon$ 和终点 $a$ 都已经固定，变化的只有 $\tau$。沿这条直线移动时，速度等于终点减去起点，且不随生成时间改变。路径是我们自己定义的，它的速度也可以直接计算，不需要额外标注。

训练时把这个解析速度 $u=a-\epsilon$ 作为标签。给定任意采样的中间状态 $x_\tau$，网络都可以直接得到对应的速度监督，而不需要真实执行这段生成过程。

<a id="s-3-3"></a>

### 3.3 CFM 的 MSE 损失

网络输入 $(x_\tau,\tau,o)$，预测 $\hat u=v_\theta(x_\tau,\tau,o)$。我们用可计算的 $a-\epsilon$ 当标签：

$$
\boxed{\mathcal L_{\mathrm{CFM}}(\theta)
=\mathbb E_{(o,a),\epsilon,\tau}
\left\|v_\theta(x_\tau,\tau,o)-(a-\epsilon)\right\|^2.}
$$

外面的 $\mathbb E$ 表示对训练样本、随机噪声和随机时间求平均。训练中的每条随机直线路径只提供一个局部监督样本，很多这样的监督样本共同约束整个速度场。更完整的数学解释放在附录 C★。

训练时，每轮对每个样本通常只采样一个生成时刻。不需要把 $\tau=0$ 到 1 的过程完整跑一遍。

<a id="s-4"></a>

## 4. ODE 推理与采样随机性

<a id="s-4-1"></a>

### 4.1 Euler 法求解 ODE

训练结束后，推理时不再有专家动作 $a$，只有当前观测 $o$ 和训练好的速度网络。先采样 $z_0\sim\mathcal N(0,I)$，再将生成时间均分为 $N$ 步，每步长度 $\Delta\tau=1/N$。Euler 法在每一步先预测速度，再据此更新整个动作向量：

$$
\boxed{z_{k+1}=z_k+\Delta\tau\,
 v_\theta(z_k,k\Delta\tau,o),\qquad k=0,\ldots,N-1.}
$$

这里 $z_k$ 是第 $k$ 次迭代的动作向量，对应的生成时间为 $k\Delta\tau$。例如取 $N=10$，网络依次在 $\tau=0,0.1,\ldots,0.9$ 预测速度，更新十次后得到 $z_{10}$。积分步数决定网络需要调用多少次，也影响最终的数值精度。

<a id="s-4-2"></a>

### 4.2 策略的随机性与确定性

标准的 ODE 采样只在开始时采样一次噪声，随后各步不再追加随机噪声。因此可以写成：

$$
\hat a=\Phi_\theta(o,\epsilon).
$$

在相同的观测和初始噪声下，这个 ODE 生成过程是确定的；每次重新采样初始噪声，则可能得到不同的动作。也就是说，网络本身输出确定的速度，但整体 Policy 仍然能够生成多种动作。

| 比较条件 | 预期结果 |
| --- | --- |
| 相同观测、相同噪声 | 相同生成结果 |
| 相同观测、不同噪声 | 可以得到不同动作 |
| 不同观测、相同噪声 | 可以得到不同动作 |


<a id="s-4-3"></a>

### 4.3 多步积分的必要性

在线性插值的训练样本中，起点 $\epsilon$ 和终点 $a$ 都已确定，因此该条路径的监督速度 $a-\epsilon$ 是常量。推理时只有当前中间动作 $z_\tau$，网络需要在每一个生成时刻重新估计局部速度；随着 $z_\tau$ 变化，预测速度也会变化。

多步积分让模型能够根据不断更新的中间状态调整生成方向。Consistency、Reflow 和蒸馏等方法则进一步研究少步生成。附录 C★ 会推导独立配对的线性 FM 在一步 Euler 下为何得到条件均值。

<a id="s-5"></a>

## 5. Robot Learning 中的基本建模

<a id="s-5-1"></a>

### 5.1 动作替换为 Action Chunk

单个动作 $a_t\in\mathbb R^D$ 可以是关节位置、末端位姿的某种表示，或其他控制指令。若一次预测未来 $H$ 步：

$$
A_t=[a_t,a_{t+1},\ldots,a_{t+H-1}]
\in\mathbb R^{H\times D}.
$$

例如 $H=50,D=19$，一份 Chunk 含有 950 个数。FM 在这个 950 维空间中生成样本。

观察数据为 $o_t$，生成模型学习的是 $p(A_t\mid o_t)$。噪声 $\epsilon$ 与 $A_t$ 同形状：

$$
X_t^\tau=(1-\tau)\epsilon+\tau A_t,
\qquad U=A_t-\epsilon.
$$

网络输出 $v_\theta(X_t^\tau,\tau,o_t)$，形状仍是 $H\times D$。这意味着未来 $H$ 步动作被当作一个整体来生成。网络可以同时建模不同关节之间、以及连续控制时刻之间的相关性，而无需沿物理时间逐步自回归预测；每次 Flow Time 更新的是整张 $H\times D$ 动作矩阵。

![图 2：Action Chunk 的线性插值。左侧是独立高斯噪声，中间矩阵按线性插值计算，右侧是具有时间连续性的动作样本。](assets/figure_02_action_chunk.svg)

*图 2：Action Chunk 的线性插值。中间矩阵取 $\tau=0.6$，三张热力图共用同一色标。*

<a id="s-5-2"></a>

### 5.2 数据的 shape 与网络架构选择

先对演示轨迹做滑动窗口截取：观测取自当前时刻 $t$，标签是从 $t$ 开始的未来 $H$ 个专家动作。

| 变量 | 一个 Batch 的形状 | 解释 |
| --- | --- | --- |
| `obs` | `[B, O]`，或图像等结构 | 当前条件；MLP 示例使用状态向量 |
| `actions` | `[B, H, D]` | 专家动作序列 |
| `noise` | `[B, H, D]` | 与动作同形状的高斯噪声 |
| `tau` | `[B]` | 每个样本一个时间 |
| `tau_expand` | `[B, 1, 1]` | 便于在动作维和时间步维上广播 |
| `x_tau`、`target_velocity` | `[B, H, D]` | 中间状态与训练标签 |
| `pred_velocity` | `[B, H, D]` | 网络输出 |

从网络输入来看，需要把三个来源的信息合起来：Observation 表示当前环境，Noisy Action Chunk 表示待更新的动作，Flow Time 表示目前的生成阶段。小规模 state-based Policy 可以直接将三者编码后拼接进 MLP；视觉条件更复杂时，可以用 U-Net 或 Transformer。

以 Transformer 为例，先把每个未来动作映射成一个连续 Action Token，再通过 Attention 建模这些 token 之间的联系，同时注入观测和时间编码。最后将每个 token 投影回动作维度，得到整段 Chunk 的速度预测。下面的 π₀ 就是这一思路在 VLA 中的实现。

<a id="s-5-3"></a>

### 5.3 π₀：VLM 与 Flow Matching Action Expert

[π₀: A Vision-Language-Action Flow Model for General Robot Control](https://arxiv.org/abs/2410.24164)（Physical Intelligence, RSS 2025）是 Flow Matching 在 VLA 中比较典型的实现。前面介绍的 state-based FM Policy 直接把观测送入速度网络，而 π₀ 将模型扩展到图像、语言和机器人本体状态，并用一个单独的 Action Expert 来生成连续动作。它仍然以 **Action Chunk 的速度回归**为训练目标。[\[3\]](#ref-R3)

![图 3：π₀ 模型架构。原论文 Figure 3，包含 pre-trained VLM、Action Expert 及多机器人本体。](https://arxiv.org/html/2410.24164v4/x1.png)

*图 3：π₀ 原论文 Figure 3（[来源：Black et al., 2025](https://arxiv.org/abs/2410.24164)）。蓝色模块是 VLM backbone，绿色模块是 Action Expert。*

#### Model Architecture

先按从左到右的顺序读图 3：左侧是 $\pi$ dataset、Internet pre-training 和 OXE，中央是预训练的 VLM 与新增的 Action Expert，右侧展示单臂、双臂和移动操作机器人。多来源的数据训练同一个模型，而不同机器人共用这套动作生成架构。

π₀ 的基础是约 3B 参数的 **PaliGemma**。图片由 SigLIP/ViT 视觉编码器处理，和语言指令一起组成视觉语言 token；机器人还提供关节等 proprioceptive state $q_t$。输入观测可以写成

$$
o_t=[I_t^1,\ldots,I_t^n,\ell_t,q_t],
$$

其中 $I_t^i$ 是相机画面，$\ell_t$ 是语言指令。网络需要生成的仍然是未来 $H=50$ 个连续动作 $A_t\in\mathbb R^{H\times D}$。

图中最关键的设计是：**VLM backbone 和 Action Expert 是同一个 Transformer 中的两组独立权重**。图像和语言 token 经过较大的 VLM 分支；robot state 和 noisy action token 使用约 300M 参数的 Action Expert。这两组 token 在 Transformer 的 Self-Attention 中交换信息，所以 Action Expert 可以直接利用视觉语言上下文生成动作，而不只是拿到一个单独提取好的图像特征。论文将这种结构描述为一种 Mixture-of-Experts 式的设计。[\[3\]](#ref-R3)

Action Expert 的输入包括 robot state、当前的 noisy Action Chunk，以及生成时间 $\tau$ 的 sinusoidal embedding。每一个动作时间步对应一个连续 Action Token；Transformer 输出经过 Linear Projection，得到同样长度的速度序列。这里的 Token 只是 Transformer 序列中的一个位置，并不是要把连续动作离散成词表 ID。

#### Attention 与条件信息复用

π₀ 使用 Blockwise Causal Attention Mask，将 token 分成三个块：

$$
[\text{image, language}]\;\longrightarrow\;[q_t]\;\longrightarrow\;[A_t^\tau].
$$

各块内部可以双向注意，后面的块能读取前面的块。最后一块包含全部 50 个 noisy action tokens，因此这些动作 token 既能相互注意，也能读取图像、语言和机器人状态。这样，网络在预测一整段动作速度时，直接建模了动作之间的时间关系。

这套 Attention 设计也让推理更高效。一次生成 Action Chunk 时，图片、语言和 $q_t$ 不随 Flow Time 改变，可以先完成它们的 Attention Key/Value 计算并缓存。之后的每一步 Euler Integration 主要重新计算 noisy action token 的部分。**KV Cache 缓存的是本次观测对应的上下文计算结果**，而不是已经生成的动作。[\[3\]](#ref-R3)

#### Training 与 Inference

训练时，从演示中取出 $(o_t,A_t)$，再采样噪声 $\epsilon$ 与 Flow Time，构造 noisy Action Chunk。Action Expert 根据视觉语言上下文、robot state 和当前 noisy actions，预测 $A_t-\epsilon$。监督目标与第 3 节完全一致，只是网络现在有了更丰富的条件信息。

推理则从随机噪声 Action Chunk 出发，每一步更新整段动作。π₀ 论文采用 **10 次 Euler 积分**，得到未来 50 步动作，再由机器人按控制频率执行。由于模型输出的是连续动作块，不需要像语言生成那样逐个自回归预测动作 token。论文通过跨机器人本体数据训练这个共享模型，再使用高质量数据做针对性 post-training。[\[3\]](#ref-R3)

π₀ 论文以 $\tau:0\rightarrow1$ 表示噪声到数据的过程；官方 OpenPI 的 `pi0.py` 使用 $s=1-\tau$，时间从 1 积分到 0。两种记法对应如下：[\[4\]](#ref-R4)

| 项目 | π₀ 论文（$\tau$） | OpenPI 实现（$s$） |
| --- | --- | --- |
| 中间动作 | $(1-\tau)\epsilon+\tau A$ | $s\epsilon+(1-s)A$ |
| 监督速度 | $A-\epsilon$ | $\epsilon-A$ |
| 积分方向 | $0\rightarrow1$ | $1\rightarrow0$ |
| Euler 步长 | $+1/N$ | $-1/N$ |

OpenPI 的训练实现还使用 Beta 分布采样 $s=0.999Z+0.001,\;Z\sim\mathrm{Beta}(1.5,1)$，提高高噪声阶段的采样频率。它与我们在第 3 节使用的均匀采样属于同一套 FM 训练流程，区别在于不同 Flow Time 的训练权重。[\[4\]](#ref-R4)

读到这里，可以把 π₀ 理解为一个具体的系统设计：**用 VLM 提供视觉语言语义，用 Action Expert 参数化连续动作的速度场，再通过多次积分生成 Action Chunk。** Flow Matching 是动作生成的训练与采样机制，Transformer 两组权重和 Attention Mask 则决定了这些条件如何进入速度网络。

<a id="s-5-4"></a>

### 5.4 Action Chunk 与闭环频率

假设机器人以 50 Hz 消费动作，一次预测 $H=50$ 步，但只执行前 $K=10$ 步，再获取观测并重新生成。则预测覆盖 1 秒，执行窗口为 0.2 秒，名义重规划频率为 5 Hz。这个算例未计入阻塞式推理等待与通信延迟。

| 频率 | 定义 | 数值 |
| --- | --- | --- |
| 动作指令频率 | 每秒送出多少条动作指令？ | 50 Hz |
| 策略重规划频率 | 每秒用新观测生成多少段 Chunk？ | 名义 5 Hz |
| 底层控制频率 | 控制器每秒用反馈修正多少次？ | 由硬件和控制器决定 |

执行一段 Chunk 的过程中，环境还在变化；只有重新获取观测并生成下一段 Chunk，策略才会根据新状态修正动作。因此，执行窗口的长度决定了重规划的频率，也影响闭环反应速度。

<a id="s-5-5"></a>

### 5.5 与 Diffusion Policy 的比较

| 比较维度 | 噪声预测 Diffusion Policy | 线性 Flow Matching Policy |
| --- | --- | --- |
| 中间样本 | 由扩散噪声调度构造 | $(1-\tau)\epsilon+\tau A$ |
| 典型监督标签 | 加入的噪声 $\epsilon$ | 速度 $A-\epsilon$ |
| 训练方式 | 随机选取噪声级别并监督 | 随机选取生成时间并监督 |
| 典型生成方式 | DDPM、DDIM 或 ODE 等 | ODE 积分 |
| 推理随机性 | DDPM 通常逐步加噪；确定性 DDIM / ODE 不必 | 标准 ODE 只在开始采样 |
| 多模态动作建模 | 支持 | 支持 |

两者都用生成模型处理多模态 Action Chunk。实践上，Flow Matching 提供了直接的速度监督和灵活的 ODE 采样方案；它与 Diffusion 的预测参数化关系整理在附录 B★。相关背景见 [\[1\]](#ref-R1)、[\[5\]](#ref-R5)。

后续会挑选近几年有代表性的 Robot Learning paper，继续做具体案例的 pipeline 分析与 method 拆解。

<a id="s-6"></a>

## 参考资料

<a id="ref-R1"></a>

\[R1\] Yaron Lipman et al. **Flow Matching for Generative Modeling.** [论文](https://arxiv.org/abs/2210.02747) 

<a id="ref-R2"></a>

\[R2\] Yaron Lipman et al. **Flow Matching Guide and Code.** [教程](https://arxiv.org/abs/2412.06264) · [代码](https://github.com/facebookresearch/flow_matching)

<a id="ref-R3"></a>

\[R3\] Physical Intelligence. **π₀: A Vision-Language-Action Flow Model for General Robot Control.** [论文](https://arxiv.org/html/2410.24164v4)

<a id="ref-R4"></a>

\[R4\] Physical Intelligence. **OpenPI — `src/openpi/models/pi0.py`.** [源码](https://github.com/Physical-Intelligence/openpi/blob/main/src/openpi/models/pi0.py)。重点看 `compute_loss`、`embed_suffix`、`sample_actions`

<a id="ref-R5"></a>

\[R5\] Cheng Chi et al. **Diffusion Policy: Visuomotor Policy Learning via Action Diffusion.** [论文](https://diffusion-policy.cs.columbia.edu/)

<a id="ref-R6"></a>

\[R6\] Xingchao Liu, Chengyue Gong, Qiang Liu. **Flow Straight and Fast: Learning to Generate and Transfer Data with Rectified Flow.** [论文](https://arxiv.org/abs/2209.03003)

<a id="ref-R7"></a>

\[R7\] Kevin Black, Manuel Y. Galliker, Sergey Levine. **Real-Time Execution of Action Chunking Flow Policies.** [论文](https://arxiv.org/abs/2506.07339)

<a id="ref-R8"></a>

\[R8\] Sunshine Jiang et al. **Streaming Flow Policy.** [论文](https://proceedings.mlr.press/v305/jiang25a.html)

<a id="ref-R9"></a>

\[R9\] Seohong Park, Qiyang Li, Sergey Levine. **Flow Q-Learning.** [论文](https://proceedings.mlr.press/v267/park25f.html)

<a id="ref-R10"></a>

\[R10\] Max Braun et al. **Riemannian Flow Matching Policy for Robot Motion Learning.** [论文](https://arxiv.org/abs/2403.10672)


<a id="appendix-a"></a>

## 附录 A★：概率路径、Rectified Flow 与 Optimal Transport

从噪声到数据的 Flow，需要决定**如何连接一对样本**，以及**哪些噪声和数据样本配成一对**。线性插值决定前者，Independent Coupling 决定后者。

<a id="s-A-1"></a>

### A.1 概率路径与监督速度

正文选择 $x_\tau=\tau a+(1-\tau)\epsilon$。更一般地，可以定义：

$$
x_\tau=\alpha_\tau a+\sigma_\tau\epsilon.
$$

$\alpha_\tau$ 决定当前保留多少数据成分，$\sigma_\tau$ 决定保留多少噪声成分。为了从标准噪声走到数据，通常希望满足 $\alpha_0=0,\sigma_0=1$，以及 $\alpha_1=1,\sigma_1=0$，或在末端保留很小噪声。

固定 $a,\epsilon$，对时间求导：

$$
u_\tau=\dot\alpha_\tau a+\dot\sigma_\tau\epsilon.
$$

点号表示对 $\tau$ 求导。线性路径对应 $\alpha_\tau=\tau$、$\sigma_\tau=1-\tau$，于是 $\dot\alpha_\tau=1$、$\dot\sigma_\tau=-1$，速度标签就是 $u=a-\epsilon$。选择不同的路径，监督速度也按新路径的导数重新计算 [\[1\]](#ref-R1), [\[2\]](#ref-R2)。

<a id="s-A-2"></a>

### A.2 插值路径与样本配对

即使都使用直线，也仍需决定哪个噪声样本与哪个数据样本配对。正文采用独立配对：先随机抽噪声，再独立抽目标。这样很容易实现，但某些配对会跨越较长距离，训练路径也可能相互交叉。

另一种思路是，在保持起点与终点各自分布不变的情况下，选择更有结构的配对。最优传输（Optimal Transport, OT）研究的就是这类问题。以平方距离为代价：

$$
\min_{\gamma\in\Pi(p_0,p_1)}
\mathbb E_{(\epsilon,a)\sim\gamma}\|a-\epsilon\|^2.
$$

这里 $\gamma$ 是起点与终点的联合分布，也可以理解为“配对规则”；$\Pi(p_0,p_1)$ 是所有保持起点分布为 $p_0$、终点分布为 $p_1$ 的配对规则集合。这个优化寻找平均平方运输距离较小的配对。

直线插值给定一对样本之间的轨迹，OT coupling 则优化样本之间的配对。机器人条件策略还需要针对观测 $o$ 建立对应的配对关系，使生成结果满足当前任务条件。

<a id="s-A-3"></a>

### A.3 Rectified Flow 与 Reflow

Rectified Flow 同样利用直线插值与速度回归构造 ODE。Reflow 则先用已有 ODE 从起点生成终点，把生成得到的新起终点配对再拿来训练。直观上，它用已有模型产生更一致的配对，尝试让新模型的生成路线更直，从而适应更粗的积分步长 [\[6\]](#ref-R6)。

| 概念 | 重点 |
| --- | --- |
| Flow Matching | 用可计算的条件路径速度监督一个向量场 |
| 线性 FM（Independent Coupling） | 独立噪声配对、线性插值、MSE 速度回归 |
| Rectified Flow / Reflow | 直线路径与重新构造配对，改善生成轨迹的直线程度 |
| OT coupling | 在保持两端分布的约束下优化配对代价 |

这几类方法分别处理条件路径、样本配对和最终 ODE 轨迹。路径越接近直线，通常越容易用较少的积分步数完成生成。

<a id="appendix-b"></a>

## 附录 B★：噪声、数据与速度预测的转换

固定同一条概率路径，网络可以选择预测 noise、clean data 或 velocity。这些输出之间存在直接的代数关系。

<a id="s-B-1"></a>

### B.1 先从中间样本恢复对目标的估计

设

$$
x_\tau=\alpha_\tau a+\sigma_\tau\epsilon.
$$

假如网络预测的是噪声，得到 $\hat\epsilon$。我们把预测值代入原式，用移项得到一个对真实数据的估计：

$$
x_\tau-\sigma_\tau\hat\epsilon
=\alpha_\tau\hat a,
$$

$$
\hat a=\frac{x_\tau-\sigma_\tau\hat\epsilon}{\alpha_\tau},
\qquad \alpha_\tau\ne0.
$$

$\hat a$ 就是根据 noisy input 和预测噪声反推出的 clean action 估计。

<a id="s-B-2"></a>

### B.2 再将数据估计转换为速度估计

因为该路径的速度为 $\dot\alpha_\tau a+\dot\sigma_\tau\epsilon$，所以定义

$$
\hat v_\tau=\dot\alpha_\tau\hat a+\dot\sigma_\tau\hat\epsilon.
$$

代入上一节的 $\hat a$，一步步合并同类项：

$$
\begin{aligned}
\hat v_\tau
&=\dot\alpha_\tau
\frac{x_\tau-\sigma_\tau\hat\epsilon}{\alpha_\tau}
+\dot\sigma_\tau\hat\epsilon\\
&=\frac{\dot\alpha_\tau}{\alpha_\tau}x_\tau
-\frac{\dot\alpha_\tau\sigma_\tau}{\alpha_\tau}\hat\epsilon
+\dot\sigma_\tau\hat\epsilon\\
&=\frac{\dot\alpha_\tau}{\alpha_\tau}x_\tau
+\left(\dot\sigma_\tau-
\frac{\dot\alpha_\tau\sigma_\tau}{\alpha_\tau}\right)\hat\epsilon.
\end{aligned}
$$

对线性路径 $\alpha_\tau=\tau$、$\sigma_\tau=1-\tau$，在 $\tau>0$ 时得到

$$
\hat v_\tau=\frac{x_\tau-\hat\epsilon}{\tau}.
$$

<a id="s-B-3"></a>

### B.3 输出参数化与损失权重

若速度和噪声预测按上式对应，那么它们的误差满足：

$$
\hat v_\tau-u_\tau
=\left(\dot\sigma_\tau-
\frac{\dot\alpha_\tau\sigma_\tau}{\alpha_\tau}\right)
(\hat\epsilon-\epsilon).
$$

平方后，系数也需要平方。将 noise MSE 改写为 velocity MSE 时，就得到一个随时间变化的权重。因此，两种输出参数化虽然能够互相转换，训练时对不同时间段的关注程度仍可能不同。

含 $1/\tau$ 的转换在 $\tau=0$ 需要通过极限或单独定义处理。实际方法还会结合不同的噪声调度、loss weighting 和采样器；这些设计共同决定训练目标与生成行为 [\[1\]](#ref-R1), [\[2\]](#ref-R2)。

<a id="appendix-c"></a>

## 附录 C★：速度回归与分布运输

这一附录讨论一个核心问题：**为什么训练一个预测速度的 MSE 回归网络，最后能够通过 ODE 从高斯噪声生成目标动作分布？**

训练中，我们只对单条插值路径的速度做 MSE 回归；推理时，却希望同一个网络能够运输整个动作分布。两者之间的联系分为两步：先证明 MSE 学到的是局部条件平均速度，再证明这个平均速度能够产生指定的概率分布演化。推导基于线性插值，对应 Flow Matching 原论文的 Theorem 1、Theorem 2 和官方 Guide。[\[1\]](#ref-R1)[\[2\]](#ref-R2)

<a id="s-C-1"></a>

### C.1 随机变量、具体取值与已知条件

先固定机器人观测 $o$，下文的分布均指给定这一观测时的动作分布，公式中省略 $o$。$a$ 表示一个动作样本；对于 Action Chunk，它代表展平后的完整动作序列。

一次训练需要采样噪声和动作。采样之前，我们用大写字母表示随机变量；采样之后，用小写字母表示具体取到的值：

| 记号 | 含义 |
| --- | --- |
| $E$ 与 $\epsilon$ | 高斯噪声随机变量，以及某次取到的噪声值 |
| $A$ 与 $a$ | 目标动作随机变量，以及某次取到的动作值 |
| $X_\tau$ 与 $x$ | 时刻 $\tau$ 的中间状态随机变量，以及某个具体位置 |

假设噪声与目标动作独立采样：

$$
E\sim\mathcal N(0,I),\qquad
A\sim p_{\mathrm{data}},\qquad E\perp A.
$$

在固定的 Flow Time $\tau$ 下，构造

$$
X_\tau=(1-\tau)E+\tau A.
$$

这条公式定义了一次随机实验：先抽取两个随机向量，再对它们进行线性插值。由于采样结果不同，$X_\tau$ 也会不同。重复这个实验，所有中间状态形成一个分布，记作 $p_\tau$。

如果已经抽到了具体的 $\epsilon$ 和 $a$，那么这一次实验的整条路径就确定了：

$$
x_\tau=(1-\tau)\epsilon+\tau a.
$$

对 $\tau$ 求导，就得到该路径的速度：

$$
U=A-E,\qquad u=a-\epsilon.
$$

大写的 $U$ 表示“尚未采样时的随机速度”；小写的 $u$ 是某条已确定路径的速度。训练代码中的 `target_velocity = actions - noise`，计算的就是这一批样本各自的 $u$。

训练时直接使用插值公式和导数计算 $x_\tau$ 与 $u$，每个样本都得到一组监督数据。

<a id="s-C-2"></a>

### C.2 从单条路径到条件速度场

目前我们知道的是：只要知道起点 $\epsilon$ 和终点 $a$，就能算出速度 $a-\epsilon$。但一个速度场的输入应当是“当前位置和当前时间”。因此，我们先换一种表达方式。

假设已知当前位置 $x$、时间 $\tau$ 和终点 $a$，暂时不知道起点。由

$$
x=(1-\tau)\epsilon+\tau a
$$

先减去 $\tau a$，再除以 $1-\tau$，得到

$$
\epsilon=\frac{x-\tau a}{1-\tau},\qquad \tau<1.
$$

将它代入速度 $a-\epsilon$：

$$
\begin{aligned}
u_\tau(x\mid a)
&=a-\frac{x-\tau a}{1-\tau}\\
&=\frac{(1-\tau)a-x+\tau a}{1-\tau}\\
&=\frac{a-x}{1-\tau}.
\end{aligned}
$$

**$u_\tau(x\mid a)$ 的中文含义是：固定目标 $a$ 后，位于时刻 $\tau$、位置 $x$ 的粒子应当具有的速度。** 分子是剩余位移，分母是剩余生成时间。

这里的竖线表示“给定目标 $a$”。它不是概率运算符；这个符号只是提醒我们，这个速度函数还依赖一个指定的终点。

先前写成 $u_\tau(x\mid\epsilon,a)=a-\epsilon$，是在说明一条训练路径的速度。更清楚的记法是直接将这条路径的速度写成 $\dot x_\tau=a-\epsilon$。现在写成 $u_\tau(x\mid a)$，则是在说明固定终点后，整个空间中每个位置对应的速度。

两者在同一条路径上相等：

$$
u_\tau\big((1-\tau)\epsilon+\tau a\mid a\big)
=a-\epsilon.
$$

到这里完成的是代数消元：一条路径的速度已改写成依赖 $(x,\tau,a)$ 的函数。接下来才需要对不同目标求平均。

<a id="s-C-3"></a>

### C.3 条件中间状态的高斯分布

固定 $A=a$ 和时间 $\tau$ 后，

$$
X_\tau=(1-\tau)E+\tau a\quad\text{when }A=a.
$$

右边只剩下 $E$ 是随机的。它原本的均值为零、协方差为 $I$。乘以 $1-\tau$ 后，均值仍为零，协方差变为 $(1-\tau)^2I$；再加上 $\tau a$，均值平移到 $\tau a$，协方差不变。因为 $E$ 与 $A$ 独立，给定 $A=a$ 不会改变噪声的分布。把均值和协方差分别写出来：

$$
\mathbb E[X_\tau\mid A=a]
=(1-\tau)\mathbb E[E]+\tau a=\tau a,
$$

$$
\operatorname{Cov}(X_\tau\mid A=a)
=(1-\tau)^2\operatorname{Cov}(E)=(1-\tau)^2I.
$$

协方差乘以平方系数，是因为它包含两个“偏离均值”的因子；每个因子都被乘了 $1-\tau$。高斯变量经过缩放和平移仍是高斯，因此

$$
X_\tau\mid A=a
\sim\mathcal N\big(\tau a,(1-\tau)^2I\big).
$$

这句话的意思是：让许多不同噪声样本朝同一个目标 $a$ 线性移动，在时刻 $\tau$ 截取它们的位置，这些位置形成上述高斯分布。它的密度记作

$$
p_\tau(x\mid a)
=\mathcal N\big(x;\tau a,(1-\tau)^2I\big).
$$

记号 $\mathcal N(x;\mu,\Sigma)$ 表示高斯密度在 $x$ 处的函数值；$\mathcal N(\mu,\Sigma)$ 则表示这一分布本身。

**$p_\tau(x\mid a)$ 可以读成“给定 $a$ 与 $\tau$ 后，$x$ 的密度”。** 把时间写在下标，是为了突出这是一族随时间变化的分布。如果训练中又独立采样了随机时间 $T$，并令 $X=(1-T)E+TA$，那么

$$
p_{X\mid A,T}(x\mid a,\tau)=p_\tau(x\mid a).
$$

所以，$p_\tau(x\mid a)$ 也可以读成 $p(x\mid a,\tau)$。下标形式强调 $\tau$ 索引的一族分布。

<a id="s-C-4"></a>

### C.4 条件、联合与边缘分布

下面暂时不用积分。假设在固定时刻，记录了 100 条训练路径。每条路径都有一个目标标签，也有一个当前所在位置。我们关心位置是否落在某个小区域 $R$ 中。假想记录如下：

| 目标 | 当前在 $R$ 内 | 当前在 $R$ 外 | 总数 |
| --- | --- | --- | --- |
| $A=-1$ | 6 | 44 | 50 |
| $A=+1$ | 44 | 6 | 50 |
| 总数 | 50 | 50 | 100 |

从这张表里，可以读出三种不同的概率。下列比例用于解释概念，后面的高斯例子会单独计算精确数值。

**联合概率**同时描述两件事。例如，“目标是 $+1$，并且当前位置在 $R$ 内”的概率为 $44/100$。

**边缘概率**只关心其中一件事，忽略另一件事。例如，不管当前位置在哪里，目标为 $+1$ 的概率为 $(44+6)/100=1/2$。这里把不同位置的计数加起来，就消去了位置信息。

**条件概率**先筛选样本，再在筛选后的集合里计算比例。例如，已知当前位置在 $R$ 内，目标为 $+1$ 的概率为 $44/50=0.88$。分母已经从全部 100 条路径，变成满足已知条件的 50 条路径。

“条件期望”只是在这一步之后，再做一个加权平均。例如，目标 $A$ 的全局平均为

$$
\mathbb E[A]=(-1)\times0.5+(+1)\times0.5=0.
$$

但已知当前位置在 $R$ 内，目标的平均变成

$$
\mathbb E[A\mid X_\tau\in R]
=(-1)\times0.12+(+1)\times0.88=0.76.
$$

**条件期望就是：利用已经知道的信息，更新各类样本的占比，再按这些占比计算平均值。** 这里不是改变了目标数值，而是改变了求平均时考虑的样本集合。

连续变量的逻辑完全一样，只是用积分代替求和。若 $x$ 与 $a$ 都是连续变量，联合密度可以写成

$$
p_\tau(x,a)=p_\tau(x\mid a)p_{\mathrm{data}}(a).
$$

如果不关心粒子最终的目标是哪一个，就把所有可能的 $a$ 汇总起来：

$$
\begin{aligned}
p_\tau(x)
&=\int p_\tau(x,a)\,\mathrm da\\
&=\int p_\tau(x\mid a)p_{\mathrm{data}}(a)\,\mathrm da.
\end{aligned}
$$

这就叫对 $a$ 进行**边缘化**。被积分掉的是目标 $a$，最后留下的是当前位置 $x$ 的分布。

对连续变量，可以从一个很小的邻域理解密度：落在该邻域内的概率约等于密度乘以区域体积。后面说“已知位置 $x$”时，就相当于将观察区域逐渐缩小到 $x$，对应条件密度。

<a id="s-C-5"></a>

### C.5 边缘速度场的条件概率权重

现在我们想构造一个不需要指定终点的速度场。它在输入 $(x,\tau)$ 后，只输出一个速度。

我们要求的是**当前时刻、当前位置附近粒子的平均速度**。全局目标比例和局部比例可以相差很大：上一节的例子中，两个目标在全局各占一半，但区域 $R$ 中的比例是 12% 和 88%。求局部平均时，权重就取当前位置的条件概率。

假设 $x$ 附近共有 $N$ 个粒子，其中 $N_i$ 个对应目标 $a_i$，这一类粒子的速度记作 $u_\tau(x\mid a_i)$。平均速度就是

$$
\begin{aligned}
v_\tau(x)
&\approx\frac{\sum_i N_i\,u_\tau(x\mid a_i)}{N}\\
&=\sum_i u_\tau(x\mid a_i)\frac{N_i}{N}.
\end{aligned}
$$

$N_i/N$ 是已知粒子处在 $x$ 附近时，目标为 $a_i$ 的比例。区域逐渐缩小时，这个局部比例对应 $p_\tau(a_i\mid x)$。

对于连续的目标动作，将求和改为积分：

$$
\boxed{
v_\tau(x)=\int u_\tau(x\mid a)p_\tau(a\mid x)\,\mathrm da.
}
$$

它按当前位置的目标构成，对不同目标对应的速度进行加权平均。如果目标分布由有限数据集表示，积分也可以理解为对数据样本求和或求期望。这里的 $v_\tau$ 称为**边缘向量场**：它已经不再需要输入某个特定目标 $a$。

<a id="s-C-5-1"></a>

#### C.5.1 条件权重的贝叶斯展开

“目标为 $a$，位置为 $x$”这一联合密度，可以从两个方向分解：

$$
p_\tau(x,a)
=p_\tau(x\mid a)p_{\mathrm{data}}(a)
=p_\tau(a\mid x)p_\tau(x).
$$

当 $p_\tau(x)>0$ 时，两边除以 $p_\tau(x)$，得到

$$
p_\tau(a\mid x)
=\frac{p_\tau(x\mid a)p_{\mathrm{data}}(a)}{p_\tau(x)}.
$$

分子表示“这个目标在全局有多少，以及它有多容易出现在当前位置”；分母是当前位置所有目标的总密度。除法的作用是重新归一化，使所有可能目标的条件权重加起来为 1。

将它代入平均速度公式：

$$
\begin{aligned}
v_\tau(x)
&=\int u_\tau(x\mid a)
\frac{p_\tau(x\mid a)p_{\mathrm{data}}(a)}{p_\tau(x)}\,\mathrm da\\
&=\frac{\int u_\tau(x\mid a)p_\tau(x\mid a)
 p_{\mathrm{data}}(a)\,\mathrm da}{p_\tau(x)}.
\end{aligned}
$$

最后一步可以把分母移到积分外，是因为积分变量是 $a$，而 $p_\tau(x)$ 在固定 $x,\tau$ 后不随 $a$ 改变。

<a id="s-C-5-2"></a>

#### C.5.2 二元目标分布的数值例子

![图 C1：两条条件高斯密度，以及在指定位置处的先验权重与后验权重。](assets/figure_03_posterior_weights.svg)

*图 C1：$\tau=0.5$ 时，目标 $-1$ 与 $+1$ 的条件密度；在 $x=0.5$ 处，后验权重变为 11.9% 与 88.1%。*

令目标只有 $-1$ 和 $+1$，二者概率各为 $1/2$，噪声仍然是标准一维高斯。取 $\tau=0.5$，则

$$
X_{0.5}\mid A=-1\sim\mathcal N(-0.5,0.25),
$$

$$
X_{0.5}\mid A=+1\sim\mathcal N(+0.5,0.25).
$$

观察位置 $x=0.5$。这个位置正好是右侧高斯的中心，而与左侧高斯的中心相差两个标准差。一维高斯的密度公式是

$$
f(x;\mu,\sigma^2)=\frac{1}{\sigma\sqrt{2\pi}}
\exp\!\left(-\frac{(x-\mu)^2}{2\sigma^2}\right).
$$

这里 $\sigma=0.5$。右侧模式的 $x-\mu=0$，指数项为 1；左侧模式的 $x-\mu=1$，指数项为 $e^{-2}$。所以右侧密度是 $1/(0.5\sqrt{2\pi})$，左侧密度再乘上 $e^{-2}$，得到

$$
p_{0.5}(0.5\mid -1)\approx0.1080,\qquad
p_{0.5}(0.5\mid +1)\approx0.7979.
$$

再乘各自的先验概率 $1/2$，并归一化：

$$
\Pr(A=-1\mid X_{0.5}=0.5)
=\frac{0.1080\times0.5}{0.1080\times0.5+0.7979\times0.5}
\approx0.1192.
$$

另一个目标的条件概率为 $1-0.1192=0.8808$。对应的条件速度分别是

$$
u_{0.5}(0.5\mid -1)=\frac{-1-0.5}{0.5}=-3,
$$

$$
u_{0.5}(0.5\mid +1)=\frac{1-0.5}{0.5}=1.
$$

因此

$$
v_{0.5}(0.5)
\approx0.1192\times(-3)+0.8808\times1=0.5232.
$$

如果沿用全局各一半的权重，平均速度会算成 $-1$，方向也发生了反转。差异来自两类目标在当前位置的实际占比：11.92% 与 88.08%。

更一般地，错误地使用全局概率会得到

$$
\widetilde v_\tau(x)
=\int\frac{a-x}{1-\tau}p_{\mathrm{data}}(a)\,\mathrm da
=\frac{\mathbb E[A]-x}{1-\tau}.
$$

这个速度场会把粒子都拉向目标均值。令 $\mu=\mathbb E[A]$，从 $x_0$ 出发的解为 $x_\tau=(1-\tau)x_0+\tau\mu$，终点全部收缩到 $\mu$。这正说明：要保留目标分布的形状，平均速度必须根据当前位置更新权重。

现在可以把几个容易混淆的速度放在一起比较。所有行都以生成时间 $\tau$ 为背景：

| 记号 | 已知什么？ | 描述什么？ |
| --- | --- | --- |
| $u=a-\epsilon$，也曾记为 $u_\tau(x\mid\epsilon,a)$ | 具体起点 $\epsilon$、终点 $a$；$x$ 是该路径上的点 | 一条已知训练路径的速度标签 |
| $u_\tau(x\mid a)=(a-x)/(1-\tau)$ | 当前 $x,\tau$ 与指定终点 $a$ | 给定终点的条件速度场 |
| $v_\tau(x)$ | 当前 $x,\tau$，不知道终点 | 对可能终点作局部加权后的边缘速度场 |
| $v_\theta(x,\tau)$ | 与上一行相同；还固定了网络参数 | 神经网络对理想边缘速度场的近似 |

从第一行到第二行，是**代数消元**；从第二行到第三行，是**条件平均**；从第三行到第四行，是**用神经网络学习近似**。三步各自在解决不同的问题。

<a id="s-C-6"></a>

### C.6 MSE 的条件期望最优解

上一节定义了一个需要复杂概率积分的速度场。训练时却只使用标签 $U=A-E$。两者为什么能对应起来？

回到一个位置 $x$ 和一个时间 $\tau$。网络看到这组输入后，只能输出一个确定向量，记作 $b$。但是，不同的噪声与目标配对都可能产生这个中间状态，所以监督速度 $U$ 仍然可能有多种取值。

对于这组固定输入，网络最小化的是

$$
\mathbb E\left[\|b-U\|^2\mid X_\tau=x\right].
$$

设这些监督速度的条件平均为

$$
m=\mathbb E[U\mid X_\tau=x].
$$

在误差中加上再减去 $m$：

$$
b-U=(b-m)+(m-U).
$$

这里 $r^\top s$ 表示两个向量逐坐标相乘再求和。使用平方展开公式 $\|r+s\|^2=\|r\|^2+\|s\|^2+2r^\top s$，得到

$$
\begin{aligned}
\mathbb E[\|b-U\|^2\mid X_\tau=x]
={}&\|b-m\|^2\\
&+\mathbb E[\|m-U\|^2\mid X_\tau=x]\\
&+2(b-m)^\top
\mathbb E[m-U\mid X_\tau=x].
\end{aligned}
$$

最后一项为什么为零？因为 $m$ 就是 $U$ 的条件平均，所以

$$
\mathbb E[m-U\mid X_\tau=x]=m-m=0.
$$

剩下的第二项描述标签自身在这个位置有多分散，它与网络选择的 $b$ 无关。因此，要让总损失最小，只需要让第一项 $\|b-m\|^2$ 最小。最优选择就是 $b=m$。

于是，我们得到平方误差回归的结论：

$$
v^*(x,\tau)=\mathbb E[A-E\mid X_\tau=x].
$$

而在给定 $X_\tau=x,A=a$ 后，前面已经证明

$$
A-E=\frac{a-x}{1-\tau}=u_\tau(x\mid a).
$$

所以，对尚未确定的目标 $A$ 做条件平均，就正好是

$$
\mathbb E[A-E\mid X_\tau=x]
=\int u_\tau(x\mid a)p_\tau(a\mid x)\,\mathrm da
=v_\tau(x).
$$

到这里，第一件事已经证明：**网络通过 MSE 学习单条路径的速度，理论最优结果就是我们构造的边缘向量场。**

条件期望描述总体分布上的最优速度；网络利用大量训练样本，学习这一位置和时间相关的速度函数。

<a id="s-C-6-1"></a>

#### C.6.1 CFM 与 FM 的梯度等价

把刚才的误差分解，再对所有位置与训练时间求平均。记

$$
\mathcal L_{\mathrm{CFM}}
=\mathbb E\|v_\theta(X_\tau,\tau)-(A-E)\|^2,
$$

$$
\mathcal L_{\mathrm{FM}}
=\mathbb E\|v_\theta(X_\tau,\tau)-v_\tau(X_\tau)\|^2.
$$

前者使用容易计算的样本标签，后者假想我们已经知道理想边缘速度。两者满足

$$
\mathcal L_{\mathrm{CFM}}
=\mathcal L_{\mathrm{FM}}+C,
$$

$$
C=\mathbb E\|(A-E)-v_\tau(X_\tau)\|^2.
$$

数据分布、采样方式和路径已经固定，$C$ 中没有模型参数 $\theta$。它可以大于零，但对 $\theta$ 的导数为零。因此

$$
\nabla_\theta\mathcal L_{\mathrm{CFM}}
=\nabla_\theta\mathcal L_{\mathrm{FM}}.
$$

$\nabla_\theta$ 表示把损失对各个网络参数的偏导数收集起来，即优化器需要的梯度。这是期望目标之间的结论；实际单个 minibatch 的梯度仍会有采样波动。即使网络已经学到理想速度场，CFM 的样本回归损失也不一定为零，因为同一位置的监督标签本来就可能不同。

<a id="s-C-6-2"></a>

#### C.6.2 单步 Euler 的条件均值退化

在 $\tau=0$ 时，$X_0=E$。正文采用独立配对，因此即使已经知道初始噪声 $E=\epsilon$，也不会知道目标 $A$ 是哪一个。它的条件平均仍然是 $\mathbb E[A]$。取理想边缘速度场在起点的值，得到

$$
\begin{aligned}
v_0(\epsilon)
&=\mathbb E[A-E\mid E=\epsilon]\\
&=\mathbb E[A\mid E=\epsilon]-\epsilon\\
&=\mathbb E[A]-\epsilon.
\end{aligned}
$$

如果从这里用步长 1 只做一次 Euler 更新：

$$
\hat a=\epsilon+v_0(\epsilon)
=\epsilon+\mathbb E[A]-\epsilon=\mathbb E[A].
$$

噪声被抵消了，所有样本都落到同一均值。恢复机器人观测后，这个均值就是 $\mathbb E[A\mid O=o]$，正是普通平方误差行为克隆倾向输出的答案。

对于独立配对的线性路径，在理想边缘场上从 $\tau=0$ 做一步 Euler，结果就是目标分布的均值。多步生成让中间位置逐渐提供关于目标的信息；蒸馏和重新配对则可以进一步学习少步生成。

<a id="s-C-7"></a>

### C.7 连续性方程与概率质量守恒

前面证明了 MSE 的最优输出是局部平均速度。接下来要说明这一速度怎样决定整个概率分布的变化，关键是空间区域中的概率质量守恒。

先看一维空间中的一个固定区间 $[l,r]$。区间内的概率质量为

$$
M_\tau=\int_l^r p_\tau(x)\,\mathrm dx.
$$

![图 C2：概率密度曲线下的面积表示区间内概率质量，左右边界的流量决定质量的变化。](assets/figure_04_probability_flux.svg)

*图 C2：区间 $[l,r]$ 内的概率质量 $M_\tau$，以及左右边界的概率流 $j_\tau(l)$ 和 $j_\tau(r)$。*

概率质量就是随机抽取一个粒子时，它位于这个区间内的概率。粒子沿速度场 $v_\tau(x)$ 运动，区间内质量的增加，应当等于左端流入减去右端流出。

位置 $x$ 处每单位时间通过的带方向概率质量，是密度乘速度：

$$
j_\tau(x)=p_\tau(x)v_\tau(x).
$$

它称为概率流。密度大意味着附近粒子多，速度大意味着它们通过边界快。于是

$$
\frac{\mathrm d}{\mathrm d\tau}\int_l^r p_\tau(x)\,\mathrm dx
=j_\tau(l)-j_\tau(r).
$$

利用微积分基本定理，右边可以写成

$$
j_\tau(l)-j_\tau(r)
=-\int_l^r\frac{\partial j_\tau(x)}{\partial x}\,\mathrm dx.
$$

将左边的时间导数移到积分内，并把两边合并：

$$
\int_l^r\left[
\frac{\partial p_\tau(x)}{\partial\tau}
+\frac{\partial j_\tau(x)}{\partial x}
\right]\mathrm dx=0.
$$

因为它要对任意小区间成立，在适当光滑条件下，被积函数必须为零。代回 $j_\tau=p_\tau v_\tau$，便得到一维连续性方程：

$$
\frac{\partial p_\tau}{\partial\tau}
+\frac{\partial(p_\tau v_\tau)}{\partial x}=0.
$$

高维空间里，只需要同时统计每个坐标方向的净流出。这个“各方向净流出之和”叫散度：

$$
\nabla_x\cdot(p_\tau v_\tau)
=\sum_{j=1}^d\frac{\partial(p_\tau v_\tau^{(j)})}{\partial x_j}.
$$

因此高维形式是

$$
\boxed{
\partial_\tau p_\tau+\nabla_x\cdot(p_\tau v_\tau)=0.
}
$$

这里的偏导数 $\partial_\tau$ 表示固定空间位置，观察密度随时间如何变化；它与沿某个粒子轨迹计算的 ODE 导数不是同一件事。连续性方程讨论的是整个空间里的质量分布，ODE 讨论的是单个粒子的运动。

<a id="s-C-8"></a>

### C.8 边缘分布的连续性方程

对于每个固定目标 $a$，我们已经有明确的粒子路径：$(1-\tau)\epsilon+\tau a$。它们按条件速度场 $u_\tau(x\mid a)$ 移动，并形成条件密度 $p_\tau(x\mid a)$。由刚才的质量守恒推理，每一组都满足

$$
\partial_\tau p_\tau(x\mid a)
=-\nabla_x\cdot\left[p_\tau(x\mid a)u_\tau(x\mid a)\right].
$$

现在把所有目标对应的粒子混到一起。整体密度是

$$
p_\tau(x)=\int p_\tau(x\mid a)p_{\mathrm{data}}(a)\,\mathrm da.
$$

对时间求导。目标数据分布不随 Flow Time 改变，因此在允许交换求导与积分的条件下，

$$
\partial_\tau p_\tau(x)
=\int \partial_\tau p_\tau(x\mid a)p_{\mathrm{data}}(a)\,\mathrm da.
$$

将每个条件分布的连续性方程代入：

$$
\partial_\tau p_\tau(x)
=-\int\nabla_x\cdot\left[p_\tau(x\mid a)u_\tau(x\mid a)\right]
 p_{\mathrm{data}}(a)\,\mathrm da.
$$

由于积分处理的是 $a$，而散度处理的是 $x$，在相应正则条件下，可以把散度放到积分外：

$$
\partial_\tau p_\tau(x)
=-\nabla_x\cdot\left[
\int p_\tau(x\mid a)u_\tau(x\mid a)
 p_{\mathrm{data}}(a)\,\mathrm da
\right].
$$

方括号内是什么？回到 C.5 的平均速度公式，两边乘以 $p_\tau(x)$，就得到

$$
p_\tau(x)v_\tau(x)
=\int u_\tau(x\mid a)p_\tau(x\mid a)
 p_{\mathrm{data}}(a)\,\mathrm da.
$$

因此方括号正好等于 $p_\tau(x)v_\tau(x)$。代回去：

$$
\partial_\tau p_\tau(x)
=-\nabla_x\cdot\left[p_\tau(x)v_\tau(x)\right].
$$

证明完成。**条件平均速度之所以有效，是因为它保留了整体概率流：各类粒子的概率流相加，恰好等于总密度乘以这个平均速度。** 所以，每个空间区域获得或失去的概率质量都是正确的。

这也说明，我们需要保持的是每个时刻的整体分布，而不是让每一个初始噪声都复现训练时随机分配给它的那条直线。

<a id="s-C-9"></a>

### C.9 ODE、Flow Map 与 Pushforward

现在让新的粒子从高斯分布出发，并按我们得到的统一速度场运动：

$$
Y_0\sim p_0,\qquad
\frac{\mathrm dY_\tau}{\mathrm d\tau}=v_\tau(Y_\tau).
$$

这里使用 $Y_\tau$，是为了将实际 ODE 生成的粒子，与构造训练标签时的 $X_\tau=(1-\tau)E+\tau A$ 区分开。二者不必走同一条路径。

ODE 粒子的分布同样满足由 $v_\tau$ 决定的连续性方程。上一节已经证明，预先构造的 $p_\tau$ 也满足这个方程，而且两者的初始分布相同。在保证 ODE 与分布演化适定的正则条件下，它们描述同一个分布演化：$Y_\tau$ 的分布就是 $p_\tau$。

为了把“给定起点，求出稍后的位置”写得简洁，定义 Flow Map：

$$
\phi_\tau:x_0\mapsto y_\tau,
\qquad y_\tau=\phi_\tau(x_0).
$$

中文就是：**$\phi_\tau$ 把初始位置 $x_0$，映射成粒子沿这个速度场运动到时刻 $\tau$ 后的位置。** $\mapsto$ 读作“映射到”。速度场回答“现在怎么走”，Flow Map 回答“从这个起点出发，现在走到了哪里”。

把许多来自 $p_0$ 的起点都经过这个映射，所得位置形成的分布就是 $p_\tau$。用 Pushforward（推前）符号表示：

$$
p_\tau=(\phi_\tau)_\#p_0.
$$

$\#$ 表示将概率分布通过映射 $\phi_\tau$ 推送到新空间，即 Pushforward（推前）。每个初始样本都经过同一个 Flow Map，最终形成 $p_\tau$。

例如，$Z\sim\mathcal N(0,1)$，函数 $\phi(z)=2z+3$，则 $\phi(Z)\sim\mathcal N(3,4)$。单个样本层面是在算 $y=\phi(z)$，分布层面是在算 $p_Y=\phi_\#p_Z$。Flow Matching 使用的函数更复杂，但两个层面的关系完全相同。

**训练的条件直线路径可以相交，实际生成的 ODE 轨迹不需要复现这些交叉。** 在解唯一的条件下，两条不同 ODE 轨迹不能在同一时间、同一位置相交后再分叉。网络采用局部平均速度，改变了单个粒子的路线，同时保留了各时刻的整体概率分布。

<a id="s-C-10"></a>

### C.10 端点、实际误差与理论结论

本附录使用 $1-\tau$ 作为噪声系数。因此，条件密度与条件速度的普通函数表达式主要在 $\tau<1$ 上使用。到 $\tau=1$，固定目标的条件分布收缩为位于 $a$ 的点质量 $\delta_a$，不再具有通常意义下的高斯密度；$(a-x)/(1-\tau)$ 也不能直接在这里代入。

目标端点仍然明确：因为 $X_\tau=(1-\tau)E+\tau A$，当 $\tau\to1$ 时，$X_\tau\to A$，对应分布趋于目标数据分布。必要时可按极限理解端点，或在理论设定中保留一个小的终端噪声。这不影响训练时使用有限标签 $A-E$，也不要求 Euler 采样器在终点 $\tau=1$ 再计算一次速度。

整个证明建立了四个相连的结论：

1. **构造路径：** 线性插值提供可直接采样的中间分布，以及容易计算的监督速度 $A-E$。
2. **定义统一速度：** 给定当前 $x,\tau$，对可能的监督速度作条件平均，得到 $v_\tau(x)$。
3. **连接学习与运输：** MSE 的理论最优解就是这个速度场；连续性方程证明它产生我们指定的概率路径。
4. **执行生成：** 用学到的速度场，从初始噪声求解 ODE，就得到目标分布的近似样本。

前面三步建立了监督速度、边缘速度场和概率分布运输之间的数学联系。实际生成质量还取决于数据、网络拟合与数值积分精度，这些因素决定了最终样本与目标分布的接近程度。

恢复机器人观测条件后，所有步骤都在给定 $o$ 的分布下进行，最终网络学习

$$
v_\theta(x,\tau,o)
\approx\mathbb E[A-E\mid X_\tau=x,O=o].
$$

这也是本附录需要回答的完整问题：**如何通过能够采样、能够计算的单条路径速度，学到一个在整体上运输正确概率分布的条件生成策略。**
