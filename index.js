// 全局变量定义
const MODULE_NAME = 'gemini_key_rotation';
let geminiApiKeys = [];
let currentKeyIndex = 0;
let isEnabled = false;
let originalFetch = window.fetch;
let originalXHR = window.XMLHttpRequest.prototype.open;
let requestCounter = 0;
let requestLog = [];
let isDebugMode = true;
let lastApiKey = null;

// 插件初始化函数
$(document).ready(function() {
    // 延迟初始化，确保SillyTavern已完全加载
    setTimeout(checkAndInitPlugin, 1000);
});

function checkAndInitPlugin() {
    // 检查SillyTavern上下文是否可用
    if (typeof SillyTavern === 'undefined' || !SillyTavern.getContext) {
        console.log('Gemini Key Rotation: SillyTavern上下文尚未加载，等待...');
        setTimeout(checkAndInitPlugin, 1000);
        return;
    }
    
    // 开始初始化
    initPlugin();
}

function initPlugin() {
    try {
        console.log('Gemini Key Rotation: 开始初始化插件');
        
        // 添加设置面板
        $('#extensions_settings2').append(getSettingsHTML());
        
        // 首先尝试从localStorage加载备份
        try {
            const backupData = localStorage.getItem(`${MODULE_NAME}_backup`);
            if (backupData) {
                const backup = JSON.parse(backupData);
                console.log('Gemini Key Rotation: 找到本地备份数据', backup);
                
                // 检查SillyTavern设置中是否已有数据
                const context = SillyTavern.getContext();
                if (!context.extension_settings[MODULE_NAME] || 
                    !context.extension_settings[MODULE_NAME].apiKeys || 
                    context.extension_settings[MODULE_NAME].apiKeys.length === 0) {
                    
                    // 使用备份数据
                    console.log('Gemini Key Rotation: 应用备份数据');
                    context.extension_settings[MODULE_NAME] = {
                        enabled: backup.enabled,
                        apiKeys: backup.apiKeys,
                        currentKeyIndex: backup.currentKeyIndex
                    };
                }
            }
        } catch (e) {
            console.warn('无法加载备份数据', e);
        }
        
        // 加载设置
        loadSettings();
        
        // 绑定UI事件
        bindUIEvents();
        
        // 设置拦截器
        setupInterceptors();
        
        // 注册全局变量，便于在控制台调试
        window.geminiKeyRotation = {
            geminiApiKeys,
            currentKeyIndex,
            isEnabled,
            requestLog,
            getNextApiKey,
            forceKeyRotation,
            clearLog,
            saveSettings,
            loadSettings
        };
        
        // 显示通知
        showNotification('Gemini API密钥轮询插件已初始化', 'success');
        console.log('Gemini Key Rotation: 插件初始化完成 - 打开控制台并使用 window.geminiKeyRotation 访问插件功能');
    } catch (error) {
        console.error('Gemini Key Rotation: 初始化失败', error);
        showNotification('插件初始化失败', 'error');
    }
}

function loadSettings() {
    try {
        console.log('Gemini Key Rotation: 开始加载设置...');
        
        // 尝试从SillyTavern上下文加载
        const context = SillyTavern.getContext();
        let loadedSettings = false;
        
        // 从SillyTavern设置加载
        if (context.extension_settings && context.extension_settings[MODULE_NAME]) {
            const settings = context.extension_settings[MODULE_NAME];
            console.log('Gemini Key Rotation: 从SillyTavern找到设置', settings);
            
            if (settings.apiKeys && settings.apiKeys.length > 0) {
                isEnabled = settings.enabled;
                geminiApiKeys = settings.apiKeys;
                currentKeyIndex = settings.currentKeyIndex || 0;
                loadedSettings = true;
                console.log('Gemini Key Rotation: 从SillyTavern成功加载设置');
            }
        }
        
        // 如果SillyTavern设置加载失败，尝试从localStorage恢复
        if (!loadedSettings) {
            try {
                console.log('Gemini Key Rotation: 尝试从localStorage恢复设置');
                const storageData = localStorage.getItem(`ST_${MODULE_NAME}`);
                
                if (storageData) {
                    const settings = JSON.parse(storageData);
                    
                    if (settings.apiKeys && settings.apiKeys.length > 0) {
                        isEnabled = settings.enabled;
                        geminiApiKeys = settings.apiKeys;
                        currentKeyIndex = settings.currentKeyIndex || 0;
                        loadedSettings = true;
                        
                        // 恢复到SillyTavern设置中
                        context.extension_settings[MODULE_NAME] = {
                            enabled: isEnabled,
                            apiKeys: geminiApiKeys,
                            currentKeyIndex: currentKeyIndex
                        };
                        
                        console.log('Gemini Key Rotation: 从localStorage恢复设置并写入SillyTavern');
                        
                        // 立即保存
                        if (typeof context.saveSettings === 'function') {
                            context.saveSettings();
                        }
                    }
                }
            } catch (e) {
                console.warn('从localStorage恢复失败', e);
            }
        }
        
        // 如果前两种方法都失败，尝试从sessionStorage恢复
        if (!loadedSettings) {
            try {
                console.log('Gemini Key Rotation: 尝试从sessionStorage恢复设置');
                const storageData = sessionStorage.getItem(`ST_${MODULE_NAME}`);
                
                if (storageData) {
                    const settings = JSON.parse(storageData);
                    
                    if (settings.apiKeys && settings.apiKeys.length > 0) {
                        isEnabled = settings.enabled;
                        geminiApiKeys = settings.apiKeys;
                        currentKeyIndex = settings.currentKeyIndex || 0;
                        loadedSettings = true;
                        
                        // 恢复到SillyTavern设置中
                        context.extension_settings[MODULE_NAME] = {
                            enabled: isEnabled,
                            apiKeys: geminiApiKeys,
                            currentKeyIndex: currentKeyIndex
                        };
                        
                        console.log('Gemini Key Rotation: 从sessionStorage恢复设置并写入SillyTavern');
                    }
                }
            } catch (e) {
                console.warn('从sessionStorage恢复失败', e);
            }
        }
        
        // 确保索引在有效范围内
        if (currentKeyIndex >= geminiApiKeys.length && geminiApiKeys.length > 0) {
            currentKeyIndex = 0;
        }
        
        console.log('Gemini Key Rotation: 设置加载结果', {
            loadedSettings: loadedSettings,
            isEnabled: isEnabled,
            keysCount: geminiApiKeys.length,
            currentKeyIndex: currentKeyIndex
        });
        
        // 更新UI
        updateUI();
        
        // 如果有保存的密钥，显示通知
        if (geminiApiKeys.length > 0) {
            showNotification(`已加载${geminiApiKeys.length}个密钥，当前使用第${currentKeyIndex + 1}个`, 'info');
        }
        
        return loadedSettings;
    } catch (error) {
        console.error('Gemini Key Rotation: 加载设置失败', error);
        return false;
    }
}

function saveSettings() {
    try {
        // 获取SillyTavern上下文
        const context = SillyTavern.getContext();
        
        // 确保extension_settings存在
        if (!context.extension_settings) {
            context.extension_settings = {};
        }
        
        // 保存设置
        context.extension_settings[MODULE_NAME] = {
            enabled: isEnabled,
            apiKeys: geminiApiKeys,
            currentKeyIndex: currentKeyIndex
        };
        
        // 尝试所有可能的保存方法
        if (typeof context.saveSettings === 'function') {
            context.saveSettings();
        }
        
        if (typeof context.saveSettingsDebounced === 'function') {
            context.saveSettingsDebounced();
        }
        
        // 直接尝试访问全局对象
        if (typeof saveSettingsDebounced === 'function') {
            saveSettingsDebounced();
        }
        
        // 使用localStorage和sessionStorage双保险
        try {
            // 使用localStorage进行长期存储
            const storageData = JSON.stringify({
                enabled: isEnabled,
                apiKeys: geminiApiKeys,
                currentKeyIndex: currentKeyIndex,
                timestamp: Date.now()
            });
            
            localStorage.setItem(`ST_${MODULE_NAME}`, storageData);
            sessionStorage.setItem(`ST_${MODULE_NAME}`, storageData);
            
            // 额外尝试设置Cookie
            document.cookie = `ST_${MODULE_NAME}=exists; path=/; max-age=31536000`;
        } catch (e) {
            console.warn('本地存储备份失败', e);
        }
        
        console.log('Gemini Key Rotation: 设置已保存', {
            enabled: isEnabled,
            keysCount: geminiApiKeys.length,
            currentIndex: currentKeyIndex + 1
        });
    } catch (error) {
        console.error('Gemini Key Rotation: 保存设置失败', error);
    }
}

function bindUIEvents() {
    try {
        // 启用/禁用切换
        $(document).on('click', '#gemini_key_rotation_enabled', function() {
            isEnabled = $(this).prop('checked');
            saveSettings();
            updateStatus();
            
            showNotification(isEnabled ? 'Gemini API密钥轮询已启用' : 'Gemini API密钥轮询已禁用', 
                            isEnabled ? 'success' : 'warning');
        });
        
        // 添加密钥按钮
        $(document).on('click', '#gemini_key_add_btn', function() {
            addKeys();
        });
        
        // 测试轮换按钮
        $(document).on('click', '#gemini_key_test_btn', function() {
            forceKeyRotation();
        });
        
        // 查看日志按钮
        $(document).on('click', '#gemini_key_view_log_btn', function() {
            showRequestLog();
        });
        
        // 清除日志按钮
        $(document).on('click', '#gemini_key_clear_log_btn', function() {
            clearLog();
            showNotification('网络请求日志已清除', 'info');
        });
        
        // 发送按钮点击
        $(document).on('click', '#send_but', function() {
            if (!isEnabled) return;
            
            console.log('Gemini Key Rotation: 检测到发送按钮点击，当前API类型:', $('#chat_completion_source').val());
            
            // 添加到请求日志
            logRequest({
                type: 'UI事件',
                description: '发送按钮点击',
                details: {
                    apiType: $('#chat_completion_source').val(),
                    isGemini: $('#chat_completion_source').val() === 'google' || $('#chat_completion_source').val() === 'MAKERSUITE'
                },
                timestamp: new Date().toISOString()
            });
            
            // 如果是Gemini
            if ($('#chat_completion_source').val() === 'google' || $('#chat_completion_source').val() === 'MAKERSUITE') {
                // 获取下一个密钥预备使用
                const nextKey = getNextApiKey();
                if (nextKey) {
                    lastApiKey = nextKey;
                    showNotification(`已准备使用密钥 ${currentKeyIndex + 1}/${geminiApiKeys.length}`, 'info');
                    updateUI();
                }
            }
        });
        
        // 密钥输入框的回车键支持
        $(document).on('keydown', '#gemini_key_input', function(e) {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                addKeys();
            }
        });
        
        console.log('Gemini Key Rotation: UI事件已绑定');
    } catch (error) {
        console.error('Gemini Key Rotation: 绑定UI事件失败', error);
    }
}

function addKeys() {
    try {
        const keysInput = $('#gemini_key_input').val().trim();
        
        if (!keysInput) {
            showNotification('请输入API密钥', 'warning');
            return;
        }
        
        // 分割输入，支持多种分隔符
        const newKeys = keysInput.split(/[\n,; ]+/)
            .map(key => key.trim())
            .filter(key => key && key.startsWith('AIzaSy'));
            
        if (newKeys.length === 0) {
            showNotification('未找到有效的Gemini API密钥', 'warning');
            return;
        }
        
        // 添加新密钥，避免重复
        let addedCount = 0;
        for (const key of newKeys) {
            if (!geminiApiKeys.includes(key)) {
                geminiApiKeys.push(key);
                addedCount++;
            }
        }
        
        // 清空输入框
        $('#gemini_key_input').val('');
        
        // 保存设置
        saveSettings();
        
        // 更新UI
        updateUI();
        
        // 显示通知
        showNotification(`已添加 ${addedCount} 个新密钥`, 'success');
    } catch (error) {
        console.error('Gemini Key Rotation: 添加密钥失败', error);
    }
}

function setupInterceptors() {
    try {
        console.log('Gemini Key Rotation: 设置全面的网络请求拦截器');
        
        // 1. 拦截fetch请求
        setupFetchInterceptor();
        
        // 2. 拦截XMLHttpRequest请求
        setupXHRInterceptor();
        
        // 3. 使用浏览器的网络请求API（如果支持）
        setupNetworkRequestObserver();
        
        // 4. 监控DOM变化以捕捉可能的请求迹象
        setupDOMObserver();
        
        // 5. 检查SillyTavern可能的API请求函数
        monitorAPIfunctions();
        
        console.log('Gemini Key Rotation: 网络请求监控已全面设置');
    } catch (error) {
        console.error('Gemini Key Rotation: 设置拦截器失败', error);
    }
}

function setupFetchInterceptor() {
    try {
        // 保存原始fetch函数
        originalFetch = window.fetch;
        
        // 替换全局fetch函数
        window.fetch = async function(resource, options) {
            // 增加请求计数器
            requestCounter++;
            const currentRequestId = requestCounter;
            
            let url = '';
            let isGeminiReq = false;
            
            try {
                if (typeof resource === 'string') {
                    url = resource;
                } else if (resource instanceof Request) {
                    url = resource.url;
                }
                
                // 检查是否为Gemini API请求
                isGeminiReq = isGeminiRequest(url, options);
                
                // 记录请求
                logRequest({
                    id: currentRequestId,
                    type: 'fetch',
                    url: url,
                    method: options?.method || 'GET',
                    isGeminiAPI: isGeminiReq,
                    timestamp: new Date().toISOString()
                });
                
                // 检查是否为Gemini API请求
                if (isEnabled && isGeminiReq && geminiApiKeys.length > 0) {
                    try {
                        console.log(`Gemini Key Rotation: [fetch #${currentRequestId}] 检测到Gemini API请求`);
                        
                        // 获取下一个密钥
                        const nextKey = getNextApiKey();
                        if (!nextKey) {
                            console.warn(`Gemini Key Rotation: [fetch #${currentRequestId}] 没有可用的API密钥`);
                        } else {
                            // 修改请求
                            const modified = modifyRequest(resource, options, nextKey, currentRequestId);
                            resource = modified.resource;
                            options = modified.options;
                            
                            lastApiKey = nextKey;
                            
                            // 显示通知
                            showNotification(`已切换到密钥 ${currentKeyIndex + 1}/${geminiApiKeys.length}`, 'info');
                            
                            // 更新UI
                            updateUI();
                        }
                    } catch (error) {
                        console.error(`Gemini Key Rotation: [fetch #${currentRequestId}] 修改请求失败`, error);
                    }
                }
                
                // 调用原始fetch函数
                const response = await originalFetch.apply(this, [resource, options]);
                
                console.log(`Gemini Key Rotation: [fetch #${currentRequestId}] 请求完成`, {
                    状态: response.status,
                    状态文本: response.statusText
                });
                
                // 更新请求日志
                updateRequestLog(currentRequestId, {
                    status: response.status,
                    statusText: response.statusText,
                    completed: true
                });
                
                return response;
            } catch (error) {
                console.error(`Gemini Key Rotation: [fetch #${currentRequestId}] 请求失败`, error);
                
                // 更新请求日志
                updateRequestLog(currentRequestId, {
                    error: error.message,
                    completed: true,
                    failed: true
                });
                
                throw error;
            }
        };
        
        console.log('Gemini Key Rotation: fetch拦截器已设置');
    } catch (error) {
        console.error('Gemini Key Rotation: 设置fetch拦截器失败', error);
    }
}

function setupXHRInterceptor() {
    try {
        // 保存原始XMLHttpRequest.open方法
        originalXHR = window.XMLHttpRequest.prototype.open;
        
        // 替换XMLHttpRequest.open方法
        window.XMLHttpRequest.prototype.open = function(method, url, async, user, password) {
            // 增加请求计数器
            requestCounter++;
            const currentRequestId = requestCounter;
            
            console.log(`Gemini Key Rotation: [XHR #${currentRequestId}] 拦截请求开始`);
            
            // 记录请求
            logRequest({
                id: currentRequestId,
                type: 'XMLHttpRequest',
                url: url,
                method: method,
                isGeminiAPI: isGeminiRequest(url),
                timestamp: new Date().toISOString()
            });
            
            // 检查是否为Gemini API请求
            if (isEnabled && isGeminiRequest(url) && geminiApiKeys.length > 0) {
                console.log(`Gemini Key Rotation: [XHR #${currentRequestId}] 检测到Gemini API请求`);
                
                // 获取下一个密钥
                const nextKey = getNextApiKey();
                if (!nextKey) {
                    console.warn(`Gemini Key Rotation: [XHR #${currentRequestId}] 没有可用的API密钥`);
                } else {
                    // 修改URL中的API密钥
                    if (url.includes('key=')) {
                        url = url.replace(/key=[^&]+/, `key=${nextKey}`);
                        console.log(`Gemini Key Rotation: [XHR #${currentRequestId}] 已修改URL中的API密钥`);
                    }
                    
                    lastApiKey = nextKey;
                    
                    // 显示通知
                    showNotification(`已切换到密钥 ${currentKeyIndex + 1}/${geminiApiKeys.length}`, 'info');
                    
                    // 更新UI
                    updateUI();
                }
            }
            
            // 监听请求完成
            this.addEventListener('load', function() {
                console.log(`Gemini Key Rotation: [XHR #${currentRequestId}] 请求完成`, {
                    状态: this.status,
                    响应: this.responseText.substring(0, 100) + '...'
                });
                
                // 更新请求日志
                updateRequestLog(currentRequestId, {
                    status: this.status,
                    completed: true
                });
            });
            
            // 监听请求失败
            this.addEventListener('error', function(error) {
                console.error(`Gemini Key Rotation: [XHR #${currentRequestId}] 请求失败`, error);
                
                // 更新请求日志
                updateRequestLog(currentRequestId, {
                    error: 'XHR请求失败',
                    completed: true,
                    failed: true
                });
            });
            
            // 调用原始open方法
            return originalXHR.apply(this, arguments);
        };
        
        // 拦截发送
        const originalSend = window.XMLHttpRequest.prototype.send;
        window.XMLHttpRequest.prototype.send = function(body) {
            // 如果是Gemini API请求且body是JSON字符串
            if (isEnabled && geminiApiKeys.length > 0 && body && typeof body === 'string') {
                try {
                    const parsedBody = JSON.parse(body);
                    
                    // 检查是否包含Gemini相关字段
                    if (
                        (parsedBody.chat_completion_source === 'MAKERSUITE') ||
                        (parsedBody.model && typeof parsedBody.model === 'string' && parsedBody.model.includes('gemini'))
                    ) {
                        console.log('Gemini Key Rotation: 检测到Gemini API请求体');
                        
                        // 获取下一个密钥
                        const nextKey = getNextApiKey();
                        if (nextKey) {
                            // 修改请求体
                            parsedBody.reverse_proxy = true;
                            parsedBody.proxy_password = nextKey;
                            
                            // 替换原始body
                            body = JSON.stringify(parsedBody);
                            
                            lastApiKey = nextKey;
                            
                            console.log('Gemini Key Rotation: 已修改XHR请求体中的API密钥');
                            
                            // 显示通知
                            showNotification(`已切换到密钥 ${currentKeyIndex + 1}/${geminiApiKeys.length}`, 'info');
                            
                            // 更新UI
                            updateUI();
                        }
                    }
                } catch (e) {
                    // 不是JSON格式，跳过
                }
            }
            
            return originalSend.apply(this, arguments);
        };
        
        console.log('Gemini Key Rotation: XMLHttpRequest拦截器已设置');
    } catch (error) {
        console.error('Gemini Key Rotation: 设置XMLHttpRequest拦截器失败', error);
    }
}

function setupNetworkRequestObserver() {
    try {
        // 尝试使用Performance API监控网络请求
        if (window.PerformanceObserver) {
            const observer = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                    if (entry.entryType === 'resource') {
                        // 检查是否为Gemini API请求
                        const url = entry.name;
                        if (!url.endsWith('.svg') && 
                            !url.endsWith('.png') && 
                            !url.endsWith('.jpg') && 
                            !url.endsWith('.css') && 
                            !url.endsWith('.js') && 
                            (url.includes('/api/backends/chat-completions/generate') || 
                             url.includes('generativelanguage.googleapis.com'))) {
                            
                            // 增加请求计数器
                            requestCounter++;
                            
                            console.log(`Gemini Key Rotation: [Performance #${requestCounter}] 检测到Gemini网络请求`, {
                                url: entry.name,
                                initiatorType: entry.initiatorType,
                                duration: entry.duration
                            });
                            
                            // 记录请求
                            logRequest({
                                id: requestCounter,
                                type: 'PerformanceAPI',
                                url: entry.name,
                                method: '未知(Performance API)',
                                initiatorType: entry.initiatorType,
                                duration: entry.duration,
                                isGeminiAPI: true,
                                timestamp: new Date().toISOString()
                            });
                        }
                    }
                }
            });
            
            // 监控资源加载
            observer.observe({ entryTypes: ['resource'] });
            
            console.log('Gemini Key Rotation: Performance API请求监控已设置');
        } else {
            console.log('Gemini Key Rotation: 此浏览器不支持Performance API监控');
        }
    } catch (error) {
        console.error('Gemini Key Rotation: 设置Performance API监控失败', error);
    }
}

function setupDOMObserver() {
    try {
        // 监控消息容器，检测新消息
        const messageObserver = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                if (mutation.addedNodes.length) {
                    for (const node of mutation.addedNodes) {
                        // 检查是否为消息节点
                        if (node.classList && node.classList.contains('mes')) {
                            console.log('Gemini Key Rotation: 检测到新消息添加到DOM');
                            
                            // 如果最近使用了Gemini API
                            if (isEnabled && lastApiKey) {
                                // 检查消息是否包含AI回复的特征
                                const isAssistantMessage = node.classList.contains('assistant') || 
                                                          node.classList.contains('ai') || 
                                                          node.querySelector('.mes_ai');
                                
                                if (isAssistantMessage) {
                                    console.log('Gemini Key Rotation: 检测到Gemini API响应生成的消息');
                                    
                                    // 计算实际使用的密钥索引（当前索引是下一个要用的密钥）
                                    // 如果currentKeyIndex为0，说明刚刚用的是最后一个密钥
                                    const keyIndex = currentKeyIndex === 0 ? geminiApiKeys.length - 1 : currentKeyIndex - 1;
                                    
                                    // 记录到日志
                                    logRequest({
                                        type: 'DOM事件',
                                        description: 'Gemini API响应消息',
                                        details: {
                                            usedKey: lastApiKey,
                                            keyIndex: keyIndex + 1, // 显示从1开始的索引
                                            keyDisplay: `${keyIndex + 1}/${geminiApiKeys.length}`,
                                            messageText: node.textContent.substring(0, 100) + '...'
                                        },
                                        isGeminiAPI: true,
                                        timestamp: new Date().toISOString()
                                    });
                                    
                                    // 在控制台中显示详细信息
                                    console.log(`Gemini Key Rotation: 消息是使用密钥 ${keyIndex + 1}/${geminiApiKeys.length} 生成的`, {
                                        key: lastApiKey,
                                        messageText: node.textContent.substring(0, 100) + '...'
                                    });
                                    
                                    // 重置lastApiKey，避免重复记录
                                    // lastApiKey = null; // 注释掉这行，因为可能会导致连续请求问题
                                }
                            }
                        }
                    }
                }
            }
        });
        
        // 开始监控消息容器
        const messageContainer = document.getElementById('chat');
        if (messageContainer) {
            messageObserver.observe(messageContainer, { childList: true, subtree: true });
            console.log('Gemini Key Rotation: 消息DOM监控已设置');
        } else {
            console.log('Gemini Key Rotation: 未找到消息容器，DOM监控未设置');
            
            // 延迟再次尝试，有些情况下DOM可能还没完全加载
            setTimeout(() => {
                const container = document.getElementById('chat');
                if (container) {
                    messageObserver.observe(container, { childList: true, subtree: true });
                    console.log('Gemini Key Rotation: 消息DOM监控已延迟设置');
                } else {
                    // 尝试寻找其他可能的消息容器
                    const alternativeContainers = [
                        document.querySelector('.chat-container'),
                        document.querySelector('.messages-container'),
                        document.querySelector('#chat_window')
                    ];
                    
                    for (const altContainer of alternativeContainers) {
                        if (altContainer) {
                            messageObserver.observe(altContainer, { childList: true, subtree: true });
                            console.log('Gemini Key Rotation: 使用替代容器设置消息DOM监控');
                            break;
                        }
                    }
                }
            }, 5000);
        }
        
        // 还可以监控发送按钮的点击，准确捕获发送消息的时机
        const sendButton = document.getElementById('send_but');
        if (sendButton) {
            console.log('Gemini Key Rotation: 找到发送按钮，设置监控');
            
            // 我们已经在bindUIEvents函数中设置了这个事件，此处不需要重复
        }
    } catch (error) {
        console.error('Gemini Key Rotation: 设置DOM监控失败', error);
    }
}

function monitorAPIfunctions() {
    try {
        // 检查是否有generateRequest函数
        if (window.generateRequest && typeof window.generateRequest === 'function') {
            console.log('Gemini Key Rotation: 找到generateRequest函数，设置监控');
            
            // 保存原始函数
            const originalGenerateRequest = window.generateRequest;
            
            // 替换为拦截版本
            window.generateRequest = function() {
                // 增加请求计数器
                requestCounter++;
                
                console.log(`Gemini Key Rotation: [generateRequest #${requestCounter}] 函数被调用`, arguments);
                
                // 记录请求
                logRequest({
                    id: requestCounter,
                    type: 'generateRequest',
                    args: JSON.stringify(arguments),
                    timestamp: new Date().toISOString()
                });
                
                // 检查是否为Gemini请求
                if (isEnabled && arguments[0] && arguments[0].chat_completion_source === 'MAKERSUITE' && geminiApiKeys.length > 0) {
                    console.log(`Gemini Key Rotation: [generateRequest #${requestCounter}] 检测到Gemini API请求`);
                    
                    // 获取下一个密钥
                    const nextKey = getNextApiKey();
                    if (nextKey) {
                        // 修改请求参数
                        arguments[0].reverse_proxy = true;
                        arguments[0].proxy_password = nextKey;
                        
                        lastApiKey = nextKey;
                        
                        console.log(`Gemini Key Rotation: [generateRequest #${requestCounter}] 已修改API密钥`);
                        
                        // 显示通知
                        showNotification(`已切换到密钥 ${currentKeyIndex + 1}/${geminiApiKeys.length}`, 'info');
                        
                        // 更新UI
                        updateUI();
                    }
                }
                
                // 调用原始函数
                return originalGenerateRequest.apply(this, arguments);
            };
        } else {
            console.log('Gemini Key Rotation: 未找到generateRequest函数');
        }
        
        // 检查是否有generateQuietPrompt函数
        if (window.generateQuietPrompt && typeof window.generateQuietPrompt === 'function') {
            console.log('Gemini Key Rotation: 找到generateQuietPrompt函数，设置监控');
            
            // 保存原始函数
            const originalGenerateQuietPrompt = window.generateQuietPrompt;
            
            // 替换为拦截版本
            window.generateQuietPrompt = function() {
                // 增加请求计数器
                requestCounter++;
                
                console.log(`Gemini Key Rotation: [generateQuietPrompt #${requestCounter}] 函数被调用`, arguments);
                
                // 记录请求
                logRequest({
                    id: requestCounter,
                    type: 'generateQuietPrompt',
                    args: JSON.stringify(arguments),
                    timestamp: new Date().toISOString()
                });
                
                // 检查当前API类型
                if (isEnabled && $('#chat_completion_source').val() === 'google' && geminiApiKeys.length > 0) {
                    console.log(`Gemini Key Rotation: [generateQuietPrompt #${requestCounter}] 当前API为Gemini`);
                    
                    // 获取下一个密钥
                    const nextKey = getNextApiKey();
                    if (nextKey) {
                        lastApiKey = nextKey;
                        
                        console.log(`Gemini Key Rotation: [generateQuietPrompt #${requestCounter}] 准备使用新API密钥`);
                        
                        // 显示通知
                        showNotification(`已准备好下一个密钥: ${currentKeyIndex + 1}/${geminiApiKeys.length}`, 'info');
                        
                        // 更新UI
                        updateUI();
                    }
                }
                
                // 调用原始函数
                return originalGenerateQuietPrompt.apply(this, arguments);
            };
        } else {
            console.log('Gemini Key Rotation: 未找到generateQuietPrompt函数');
        }
    } catch (error) {
        console.error('Gemini Key Rotation: 设置API函数监控失败', error);
    }
}

function isGeminiRequest(url, options) {
    // 排除SVG和其他静态资源
    if (url && (
        url.endsWith('.svg') || 
        url.endsWith('.png') || 
        url.endsWith('.jpg') || 
        url.endsWith('.css') || 
        url.endsWith('.js')
    )) {
        return false;
    }
    
    // 1. 精确的URL检查 - 只匹配实际的API请求
    if (url) {
        const urlLower = url.toLowerCase();
        if (
            (urlLower.includes('/api/backends/chat-completions/generate')) ||
            (urlLower.includes('generativelanguage.googleapis.com') && urlLower.includes('generatecontent')) ||
            (urlLower.match(/\/v1(beta|alpha)\/models\/gemini.*generateContent/))
        ) {
            return true;
        }
    }
    
    // 2. 请求体检查 - 只匹配Gemini API请求
    if (options && options.body) {
        try {
            let body;
            if (typeof options.body === 'string') {
                body = JSON.parse(options.body);
            } else if (options.body instanceof FormData) {
                return false; // 无法解析FormData
            } else {
                body = options.body;
            }
            
            // 更严格的请求体检查
            if (
                (body.chat_completion_source === 'MAKERSUITE' || body.chat_completion_source === 'google') &&
                body.model && typeof body.model === 'string' && 
                (body.model.includes('gemini') || body.model.includes('palm'))
            ) {
                return true;
            }
        } catch (e) {
            // 解析错误，不是JSON
            return false;
        }
    }
    
    return false;
}

function modifyRequest(resource, options, apiKey, requestId) {
    let modifiedResource = resource;
    let modifiedOptions = { ...options };
    
    // 修改URL中的API密钥
    if (typeof resource === 'string' && resource.includes('key=')) {
        modifiedResource = resource.replace(/key=[^&]+/, `key=${apiKey}`);
        console.log(`Gemini Key Rotation: [fetch #${requestId}] 已修改URL中的API密钥`);
    } else if (resource instanceof Request && resource.url.includes('key=')) {
        const newUrl = resource.url.replace(/key=[^&]+/, `key=${apiKey}`);
        modifiedResource = new Request(newUrl, resource);
        console.log(`Gemini Key Rotation: [fetch #${requestId}] 已修改Request对象URL中的API密钥`);
    }
    
    // 修改请求体
    if (modifiedOptions && modifiedOptions.body && typeof modifiedOptions.body === 'string') {
        try {
            const body = JSON.parse(modifiedOptions.body);
            
            if (body.chat_completion_source === 'MAKERSUITE') {
                body.reverse_proxy = true;
                body.proxy_password = apiKey;
                
                modifiedOptions.body = JSON.stringify(body);
                console.log(`Gemini Key Rotation: [fetch #${requestId}] 已修改请求体中的API密钥`);
            }
        } catch (e) {
            // 不是JSON格式，跳过
        }
    }
    
    return { resource: modifiedResource, options: modifiedOptions };
}

function getNextApiKey() {
    if (geminiApiKeys.length === 0) {
        console.warn('Gemini Key Rotation: 没有可用的API密钥');
        showNotification('没有可用的API密钥', 'error');
        return null;
    }
    
    // 获取当前密钥
    const currentKey = geminiApiKeys[currentKeyIndex];
    
    // 记录使用情况
    logRequest({
        type: '密钥使用',
        description: `使用密钥 ${currentKeyIndex + 1}/${geminiApiKeys.length}`,
        details: {
            keyIndex: currentKeyIndex,
            keyDisplay: `${currentKeyIndex + 1}/${geminiApiKeys.length}`,
            key: currentKey,
            timestamp: new Date().toISOString()
        },
        isGeminiAPI: true,
        timestamp: new Date().toISOString()
    });
    
    // 更新索引到下一个密钥
    currentKeyIndex = (currentKeyIndex + 1) % geminiApiKeys.length;
    
    // 保存设置
    saveSettings();
    
    console.log(`Gemini Key Rotation: 切换到密钥 ${currentKeyIndex + 1}/${geminiApiKeys.length}`);
    
    return currentKey;
}

function forceKeyRotation() {
    if (geminiApiKeys.length === 0) {
        showNotification('没有可用的API密钥', 'error');
        return;
    }
    
    // 获取下一个密钥
    const nextKey = getNextApiKey();
    
    // 显示通知
    showNotification(`已手动切换到密钥 ${currentKeyIndex + 1}/${geminiApiKeys.length}`, 'info');
    
    // 更新UI
    updateUI();
    
    // 记录到日志
    logRequest({
        type: '手动操作',
        description: '手动密钥轮换',
        details: {
            currentKey: nextKey,
            keyIndex: currentKeyIndex,
            keyDisplay: `${currentKeyIndex + 1}/${geminiApiKeys.length}`
        },
        timestamp: new Date().toISOString()
    });
}

function checkCurrentSillyTavernKey() {
    try {
        // 尝试通过SillyTavern的API获取当前密钥
        if (typeof SillyTavern !== 'undefined' && SillyTavern.getContext) {
            const context = SillyTavern.getContext();
            if (context.secrets && typeof context.secrets.get === 'function') {
                const currentKey = context.secrets.get('MAKERSUITE');
                if (currentKey) {
                    logRequest({
                        type: '系统信息',
                        description: 'SillyTavern当前密钥检查',
                        details: {
                            hasKey: true,
                            key: currentKey
                        },
                        timestamp: new Date().toISOString()
                    });
                    
                    showNotification(`SillyTavern已配置Gemini密钥: ${currentKey}`, 'info');
                    return true;
                }
            }
        }
        
        // 如果找不到或获取失败
        logRequest({
            type: '系统信息',
            description: 'SillyTavern当前密钥检查',
            details: {
                hasKey: false
            },
            timestamp: new Date().toISOString()
        });
        
        showNotification('SillyTavern未配置Gemini密钥或无法访问', 'warning');
        return false;
    } catch (error) {
        console.error('Gemini Key Rotation: 检查SillyTavern密钥失败', error);
        showNotification('检查SillyTavern密钥失败', 'error');
        return false;
    }
}

function logRequest(request) {
    // 添加时间戳
    if (!request.timestamp) {
        request.timestamp = new Date().toISOString();
    }
    
    // 添加到日志
    requestLog.push(request);
    
    // 限制日志大小
    if (requestLog.length > 100) {
        requestLog.shift();
    }
    
    // 更新日志计数
    updateLogCounter();
}

function updateRequestLog(id, data) {
    // 查找并更新请求
    const requestIndex = requestLog.findIndex(r => r.id === id);
    if (requestIndex !== -1) {
        requestLog[requestIndex] = { ...requestLog[requestIndex], ...data };
    }
    
    // 更新日志计数
    updateLogCounter();
}

function clearLog() {
    requestLog = [];
    updateLogCounter();
}

function updateLogCounter() {
    // 更新日志计数显示
    $('#gemini_key_log_counter').text(requestLog.length);
}

function showRequestLog() {
    // 创建日志HTML
    let logHtml = '<div style="max-height: 500px; overflow-y: auto; padding: 10px;">';
    logHtml += '<h3>Gemini API密钥轮询 - 网络请求日志</h3>';
    
    if (requestLog.length === 0) {
        logHtml += '<p>暂无请求日志</p>';
    } else {
        logHtml += '<table style="width: 100%; border-collapse: collapse;">';
        logHtml += '<tr><th style="border: 1px solid #ccc; padding: 5px;">时间</th><th style="border: 1px solid #ccc; padding: 5px;">类型</th><th style="border: 1px solid #ccc; padding: 5px;">描述</th><th style="border: 1px solid #ccc; padding: 5px;">API密钥</th><th style="border: 1px solid #ccc; padding: 5px;">状态</th></tr>';
        
        // 逆序显示日志（最新的在前）
        for (let i = requestLog.length - 1; i >= 0; i--) {
            const log = requestLog[i];
            const time = new Date(log.timestamp).toLocaleTimeString();
            const isGemini = log.isGeminiAPI || (log.details && log.details.isGemini);
            
            let description = '';
            if (log.url) {
                description = `URL: ${log.url.substring(0, 50)}${log.url.length > 50 ? '...' : ''}`;
            } else if (log.description) {
                description = log.description;
            } else {
                description = JSON.stringify(log).substring(0, 50) + '...';
            }
            
            // 提取API密钥信息
            let keyInfo = '未知';
            if (log.details && log.details.keyIndex !== undefined) {
                keyInfo = `索引: ${log.details.keyIndex}/${geminiApiKeys.length}, ${log.details.key || ''}`;
            } else if (log.details && log.details.keyDisplay) {
                keyInfo = log.details.keyDisplay;
            } else if (log.details && log.details.usedKey) {
                keyInfo = `${log.details.usedKey}`;
            } else if (log.type === '密钥使用') {
                keyInfo = description;
            }
            
            // 状态信息
            let status = '';
            if (log.status) {
                status = `${log.status} ${log.statusText || ''}`;
            } else if (log.completed) {
                status = log.failed ? '失败' : '完成';
            } else if (log.error) {
                status = `错误: ${log.error}`;
            } else {
                status = isGemini ? '✓ Gemini' : '';
            }
            
            logHtml += `<tr style="background-color: ${isGemini ? 'rgba(107, 104, 255, 0.1)' : 'transparent'}">`;
            logHtml += `<td style="border: 1px solid #ccc; padding: 5px;">${time}</td>`;
            logHtml += `<td style="border: 1px solid #ccc; padding: 5px;">${log.type || '未知'}</td>`;
            logHtml += `<td style="border: 1px solid #ccc; padding: 5px;">${description}</td>`;
            logHtml += `<td style="border: 1px solid #ccc; padding: 5px;">${keyInfo}</td>`;
            logHtml += `<td style="border: 1px solid #ccc; padding: 5px;">${status}</td>`;
            logHtml += '</tr>';
        }
        
        logHtml += '</table>';
    }
    
    logHtml += `
    <div style="margin-top: 15px; display: flex; justify-content: space-between;">
        <button id="gemini_key_export_log" class="menu_button">导出日志</button>
        <button id="gemini_key_close_log" class="menu_button">关闭</button>
    </div>`;
    
    logHtml += '</div>';
    
    // 使用SillyTavern的弹窗系统
    if (typeof callPopup === 'function') {
        callPopup(logHtml, 'text');
        
        // 绑定导出和关闭按钮事件
        setTimeout(() => {
            $('#gemini_key_export_log').on('click', function() {
                exportLogToFile();
            });
            
            $('#gemini_key_close_log').on('click', function() {
                closePopup();
            });
        }, 100);
    } else {
        // 创建一个临时对话框作为后备方案
        const dialogDiv = document.createElement('div');
        dialogDiv.innerHTML = logHtml;
        dialogDiv.style.position = 'fixed';
        dialogDiv.style.top = '50%';
        dialogDiv.style.left = '50%';
        dialogDiv.style.transform = 'translate(-50%, -50%)';
        dialogDiv.style.backgroundColor = 'var(--background-color, #333)';
        dialogDiv.style.border = '1px solid var(--border-color, #444)';
        dialogDiv.style.borderRadius = '10px';
        dialogDiv.style.padding = '20px';
        dialogDiv.style.zIndex = '9999';
        dialogDiv.style.maxWidth = '90%';
        dialogDiv.style.maxHeight = '80%';
        dialogDiv.style.overflow = 'auto';
        
        document.body.appendChild(dialogDiv);
        
        // 绑定对话框中的按钮事件
        dialogDiv.querySelector('#gemini_key_export_log').addEventListener('click', function() {
            exportLogToFile();
        });
        
        dialogDiv.querySelector('#gemini_key_close_log').addEventListener('click', function() {
            document.body.removeChild(dialogDiv);
        });
    }
    
    // 导出日志到文件
    function exportLogToFile() {
        const logData = JSON.stringify(requestLog, null, 2);
        const blob = new Blob([logData], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `gemini-key-rotation-log-${new Date().toISOString().replace(/:/g, '-')}.json`;
        a.click();
        
        URL.revokeObjectURL(url);
        showNotification('日志已导出', 'success');
    }
}

function updateUI() {
    // 更新启用状态
    $('#gemini_key_rotation_enabled').prop('checked', isEnabled);
    
    // 更新密钥列表
    updateKeyList();
    
    // 更新状态文本
    updateStatus();
}

function updateKeyList() {
    const $keyList = $('#gemini_key_list');
    $keyList.empty();
    
    if (geminiApiKeys.length === 0) {
        $keyList.append('<div>未添加密钥</div>');
        return;
    }
    
    for (let i = 0; i < geminiApiKeys.length; i++) {
        const key = geminiApiKeys[i];
        const isActiveKey = i === currentKeyIndex;
        
        const $keyItem = $(`
            <div class="gemini-key-item ${isActiveKey ? 'gemini-key-current' : ''}">
                <div class="gemini-key-text">
                    密钥 ${i + 1}: ${key} ${isActiveKey ? '(当前使用)' : ''}
                </div>
                <div class="gemini-key-controls">
                    <button class="menu_button gemini-key-remove-btn" data-index="${i}">删除</button>
                </div>
            </div>
        `);
        
        $keyList.append($keyItem);
    }
    
    // 绑定删除按钮事件
    $('.gemini-key-remove-btn').off('click').on('click', function() {
        const index = $(this).data('index');
        
        // 删除密钥
        geminiApiKeys.splice(index, 1);
        
        // 调整currentKeyIndex
        if (currentKeyIndex >= geminiApiKeys.length) {
            currentKeyIndex = geminiApiKeys.length > 0 ? 0 : 0;
        }
        
        // 保存设置
        saveSettings();
        
        // 更新UI
        updateUI();
        
        // 显示通知
        showNotification('密钥已删除', 'success');
    });
}

function updateStatus() {
    $('#gemini_key_status').html(`
        当前状态: ${isEnabled ? '已启用' : '已禁用'} | 
        密钥数量: ${geminiApiKeys.length} | 
        当前索引: ${geminiApiKeys.length > 0 ? (currentKeyIndex + 1) : 0}/${geminiApiKeys.length}
    `);
}

function getSettingsHTML() {
    return `
    <div class="gemini-key-rotation-settings">
        <div class="gemini-key-rotation-header">
            <h3>Gemini API密钥轮询</h3>
            <label class="checkbox_label">
                <input type="checkbox" id="gemini_key_rotation_enabled" ${isEnabled ? 'checked' : ''}>
                <span>启用</span>
            </label>
        </div>
        
        <div class="gemini-key-list" id="gemini_key_list"></div>
        
        <div class="gemini-key-input-wrapper">
            <textarea id="gemini_key_input" class="gemini-key-input" placeholder="输入Gemini API密钥，多个密钥可用换行、逗号、分号或空格分隔" rows="4"></textarea>
            <button id="gemini_key_add_btn" class="menu_button">添加密钥</button>
        </div>
        
        <div style="display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0;">
            <button id="gemini_key_test_btn" class="menu_button">手动切换下一个key</button>
            <button id="gemini_key_view_log_btn" class="menu_button">查看请求日志 (<span id="gemini_key_log_counter">0</span>)</button>
            <button id="gemini_key_clear_log_btn" class="menu_button">清除日志</button>
        </div>
        
        <div class="gemini-key-status" id="gemini_key_status">
            当前状态: ${isEnabled ? '已启用' : '已禁用'} | 
            密钥数量: ${geminiApiKeys.length} | 
            当前索引: ${geminiApiKeys.length > 0 ? (currentKeyIndex + 1) : 0}/${geminiApiKeys.length}
        </div>
        
        <div style="margin-top: 15px; padding: 10px; border: 1px solid var(--border-color, #444); border-radius: 5px; background-color: rgba(0, 0, 0, 0.1);">
            <h4 style="margin-top: 0;">使用说明</h4>
            <ol style="padding-left: 20px; margin: 5px 0;">
                <li>添加多个Gemini API密钥（每行一个或用逗号分隔）</li>
                <li>启用插件后发送消息时将自动轮换使用密钥</li>
                <li>查看请求日志可以确认密钥使用情况</li>
                <li>每次发送消息后自动切换到下一个密钥</li>
            </ol>
        </div>
    </div>
    `;
}

// 辅助函数：显示通知
function showNotification(message, type = 'info', duration = 5000) {
    if (typeof toastr !== 'undefined') {
        toastr[type](message, 'Gemini Key Rotation');
    } else {
        // 如果toastr不可用，使用内置的callPopup
        if (typeof callPopup === 'function') {
            callPopup(message, 'text');
        } else {
            // 最后才使用alert
            console.log(`Gemini Key Rotation: ${message}`);
        }
    }
}